# How an LLM Generates a Reply

Follow a single prompt from tokens and Transformer blocks through logits, the KV cache, sequential decode, and GPU memory bottlenecks.

> **New to matrix shapes, dot products, or terms like RoPE and logits?** Start with [Prerequisites, symbols, and definitions](#prerequisites-symbols-and-definitions) at the end, or jump back to it anytime.

## How a reply is generated

When you send `"Hello world"` to a language model and see `"!!"` appear, the model does not write the whole reply at once. It predicts one **token** (a word, fragment, or punctuation mark) per pass, feeding that token back until it selects a hidden `STOP` token that ends the reply without printing.

Before your request arrives, the server has usually loaded the model's parameters, called **weights**, into GPU memory so many requests share them. Our toy model uses two blocks and weights chosen to make the arithmetic easy to follow. Its output layer was fitted to produce the three sets of logits in this example. **Llama 3.1 8B** has 32 blocks and about eight billion learned parameters.

Once the CPU splits your prompt into token IDs, the GPU runs those frozen weights in two phases. First, **prefill** processes all prompt tokens in parallel, saves information about the prompt, and predicts the first `"!"`. The wait from submission until that token appears is **time to first token (TTFT)**. Then **decode** processes one generated token at a time using saved context, extending that context with each pass; the time between consecutive visible tokens is **inter-token latency (ITL)**.

![Figure 1A. The CPU sends three token IDs. Prefill predicts !, the next pass predicts another ! and the last pass selects STOP. All passes use the same weights.](fig-1a.svg)

*Figure 1A.* Prefill predicts the first `!`. Decode 1 reads it and predicts another `!`. Decode 2 reads the second `!` and selects `STOP`.

## Prefill begins: text, tokens, and embeddings

Transformer layers operate on numeric matrices rather than raw text, so the CPU runs a **tokenizer** before GPU prefill begins. It splits your prompt into pieces from a fixed vocabulary and assigns each a zero-based integer ID. In our toy vocabulary, `" world"` (including the leading space before `world`) maps to ID `2`. That ID carries no numerical meaning; it only names a row index.

On the GPU, each ID selects one row from the model's frozen **embedding table** with no matrix multiplication. That row is the token's **embedding**, a list of numbers representing the token, and a repeated ID fetches the same row at any position. Stacking those rows in prompt order builds the **activation matrix**, the live per-request values entering the first Transformer block.

![Figure 2A. Each of three integer IDs selects one four-number row. The other three rows stay unread. At Llama scale the same lookup returns 24 KiB.](fig-2a.svg)

In Figure 2A, our toy splits `"Hello"` into `"He"` and `"llo"` and uses sparse four-number rows for hand math. Llama 3.1 8B learns dense 4,096-number rows in 2-byte `BF16` floating-point format across 128,256 tokens, so three tokens pull just `24 KiB` from a `1,002 MiB` (`~1.05 GB`) table and leave nearly all of it unread. The comparison holds the count at three, since a real tokenizer and chat template can change it. We use BF16 to estimate storage. The toy calculations use 64-bit floating point and round only for display, so the printed values may not add up exactly.

## Inside one Transformer block

The embedding for `" world"` depends only on its token ID. By the end of the first **Transformer block** (or layer), its row also carries context from `"He"` and `"llo"`. Every block takes a `[3, 4096]` activation matrix (`[3, 4]` in the toy) and outputs the same shape, adding two sequential updates onto a running **residual stream** rather than overwriting earlier work.

Before **self-attention**, **RMSNorm** rescales a copy of each row using its root mean square and learned scale factors, keeping branch inputs steady while leaving the stream unnormalized. Attention uses those normalized rows to mix information from the current and earlier positions, and the block adds the result back to the incoming row to form a first sum.

A second RMSNorm rescales that first sum for the **SwiGLU feed-forward network (MLP)**, which transforms each row independently. Two learned matrices widen each row into `gate` and `up` vectors (`4,096` to `14,336` in Llama 3.1 8B; `4` to `6` in the toy). The network applies **SiLU** to each entry of `gate`, then multiplies the result by the matching entry of `up` (`SiLU(gate) ⊙ up`). The `W_down` matrix projects this product back to the original width, and the block adds it to the first sum.

![Figure 3A. Two residual additions preserve the input shape. Attention mixes positions, then the gated MLP transforms each row independently.](fig-3a.svg)

*Figure 3A.* The toy model runs two blocks and Llama 3.1 8B runs 32, each using its own weights to update `" world"`.

Self-attention is where token positions interact. In our toy block's single **attention head**, three matrices (`W_Q`, `W_K`, and `W_V`) project each normalized row into three views. Consider how `"llo"` contributes to `" world"`:

Query (`Q`)
: The vector `" world"` uses to search for matches.

Key (`K`)
: The vector `"llo"` advertises for comparison with that query.

Value (`V`)
: The information `"llo"` contributes to the blend.

To score each pair, the head takes a **dot product** ($Q K^{\mathsf{T}}$), multiplying matching entries and summing them. Because dot products ignore word order on their own, **Rotary Position Embeddings (RoPE)** first rotate coordinate pairs in `Q` and `K` at a different rate for each pair. In the toy model, the first pair rotates by `1` radian per position and the second by `0.01`. Both start at zero for `"He"`. The difference between the query and key positions determines their relative rotation. `V` carries content rather than match scores, so it stays unrotated.

The head divides scores by the square root of its width, $\sqrt{d_{\mathrm{head}}}$ ($\sqrt{4} = 2$ here), to keep values steady, then applies a **causal mask** setting future positions to `-∞`. **Attention softmax** raises `e` to each score and divides by the row total so allowed weights sum to `100%`, while masked cells drop to `0%` because $e^{-\infty} = 0$. Finally, each position sums its weighted `V` vectors and multiplies by `W_o` to form the update returning to Figure 3A's first `+`.

![Figure 3B. The causal mask excludes future tokens. The last query scores all three keys and blends the values with weights of 9.0, 24.5 and 66.5 percent.](fig-3b.svg)

In Figure 3B's bottom row for `" world"`, `"He"` scores `0` yet earns `9.0%` because $e^0 = 1$. Using the five-decimal weights in the diagram, `"llo"` contributes `0.24473 × 2 ≈ 0.489` to the blend's second slot. After `W_o` mixes all four entries, its third entry enters Figure 3A's first `+`, where `2 + (-1.362) = 0.638` gives the first residual sum. In Llama 3.1 8B, 32 query heads divide scores by $\sqrt{128}$, join 32 separate 128-number blends into `[3, 4096]`, and multiply by `W_o`; the KV cache section explains why four query heads share one key and value head.

### Verification: Block 1 and Block 2 toy numbers (position 3: `" world"`)

Dot products for `Q_world = [2, 0, 0, 0]` against rotated keys `"He" [0, 1, 0, 1]`, `"llo" [1, 0, 1, 0]`, and `" world" [2, 1, 0, 0]` give `[0, 2, 4] / 2 = [0, 1, 2]`. Softmax weights shown to five decimal places, `[0.09003, 0.24473, 0.66524]`, multiply `V` to give `[0.090, 0.489, 1.996, 0]`.

| Operation (Pos 3 · `" world"`) | Block 1 | Block 2 |
| --- | --- | --- |
| Block input | `[0, 0, 2, 0]` | `[0.842, -0.279, 0.715, 0.105]` |
| Rotated `Q` | `[2, 0, 0, 0]` | `[0.727, 1.815, 0.820, -0.024]` |
| Rotated `K` (saved) | `[2, 1, 0, 0]` | `[0.580, 0.240, 0.030, 0.676]` |
| Value `V` (saved) | `[0, 0, 3, 0]` | `[-1.132, 1.722, 0.826, 0.991]` |
| Allowed scores -> Softmax | `[0, 1, 2]` -> `[9.0%, 24.5%, 66.5%]` | `[0.347, 0.539, 0.433]` -> `[30.3%, 36.7%, 33.0%]` |
| Weighted `V` -> `× W_o` | `[0.090, 0.489, 1.996, 0]` -> `[0.729, -0.954, -1.362, -0.019]` | `[-1.137, 0.659, -0.113, -0.017]` -> `[-0.710, -0.632, 0.222, 0.037]` |
| First residual sum (`+` #1) | `[0.729, -0.954, 0.638, -0.019]` | `[0.133, -0.911, 0.937, 0.142]` |
| SwiGLU down projection | `[0.113, 0.675, 0.077, 0.123]` | `[0.115, 0.032, 0.022, 0.114]` |
| Block output (`+` #2) | `[0.842, -0.279, 0.715, 0.105]` | `[0.248, -0.879, 0.959, 0.256]` |

## Choosing the first token: logits, softmax, and sampling

After the final block, only the last prompt row (`" world"`) moves forward, because earlier rows already supplied their keys and values and only this position attended across all of `"Hello world"`. The model slices that vector (`[1, 4096]` in Llama 3.1 8B; `[1, 4]` in the toy), applies final RMSNorm, and multiplies by the learned **LM head** (`[4096, 128256]` in Llama 3.1 8B; `[4, 6]` in the toy).

The result is one raw score, or **logit**, per vocabulary token: 6 in our toy and 128,256 in Llama 3.1 8B. Logits are unbounded and can be zero or negative, so `3.0` is not a percentage. **Greedy decoding** skips probabilities and takes the ID with the highest logit.

The previous section used softmax to weight prompt positions; here **output softmax** turns logits into next-token probabilities totaling `100%`. For each logit `z`, it computes $e^{z/T}$ using a **temperature (`T`)** setting and divides by the total across the vocabulary. At `T = 1.0`, a score of `3.0` is about 2.7 times as likely as `2.0`; lowering `T` widens scaled gaps to favor top scores, while raising it flattens the spread.

```math
p_i = \frac{e^{z_i/T}}{\sum_j e^{z_j/T}}
```

**Sampling** picks one ID at random by laying probabilities along a ribbon from `0` to `1` and selecting whichever token a uniform draw `u` lands on. Before drawing `u`, **Top-k** can keep only the `k` most likely tokens, or **Top-p** can keep the smallest top set reaching cumulative probability `p`, rescaling the survivors to `100%`.

![Figure 4A. The last hidden row yields six logits. The most likely token is ! at 60.5 percent, but the example draw of 0.80 selects the period.](fig-4a.svg)

<details>
<summary>All six probabilities by temperature and top-p</summary>

For the toy model, final RMSNorm gives `[0.367, -1.304, 1.422, 0.379]`. Multiplying by the `[4, 6]` LM head gives six logits.

| Token ID | Raw logit | Softmax (`T = 1.0`, before filtering) | Cumulative ribbon (`T = 1.0`) | Softmax (`T = 0.5`) | After `Top-p 0.80` (rescaled) |
| --- | --- | --- | --- | --- | --- |
| `#0 "He"` | `0.0` | `3.0%` | `0.000-0.030` | `0.2%` | cut |
| `#1 "llo"` | `0.0` | `3.0%` | `0.030-0.060` | `0.2%` | cut |
| `#2 " world"` | `0.0` | `3.0%` | `0.060-0.090` | `0.2%` | cut |
| `#3 "!"` | `3.0` | `60.5%` | `0.090-0.695` | `86.1%` | `73.1%` |
| `#4 "."` | `2.0` | `22.3%` | `0.695-0.918` | `11.7%` | `26.9%` |
| `#5 STOP` | `1.0` | `8.2%` | `0.918-1.000` | `1.6%` | cut |

</details>

*Selection outcomes:* **Greedy (walkthrough)** picks the highest raw logit (`3.0`), returning `ID 3 ("!")` without running softmax. **Sampling (`All, T = 1.0`)** with a uniform draw of `u = 0.80` lands inside `0.695-0.918`, returning `ID 4 (".")`.

In Figure 4A, `"!"` leads at `60.5%`, while zero-logit tokens still receive `3.0%` each because $e^0 = 1$. Even so, `u = 0.80` lands on `"."`, showing why a favorite can lose under sampling. Expand the probability table above to compare two settings.

1. Lowering `T` from `1.0` to `0.5` with all tokens active expands `"!"` to `86.1%` (`0.006-0.868`), covering the `0.80` marker so `"!"` replaces `"."` as the sampled pick.
2. Keeping `T = 1.0`, **Top-k 3** retains `"!"`, `"."`, and `STOP` (`91.0%` combined before rescaling), whereas **Top-p 0.80** drops `STOP` because the pre-filter softmax probabilities for `"!"` (`60.5%`) and `"."` (`22.3%`) already sum to `82.8%`, rescaling those two survivors to `73.1%` and `26.9%`.

Our walkthrough follows the greedy choice, `"!"` (ID `3`). Next, the model reuses the prompt's keys and values instead of running `"Hello world"` through the blocks again.

## What the KV cache remembers

Generating a second token does not require recomputing `"He"`, `"llo"`, and `" world"` from scratch. Because causal masking hides future tokens and each token's RoPE angle depends only on its own position, appending later tokens keeps earlier hidden states, queries, keys, and values mathematically unchanged in every block. Future steps still attend to those positions, using each new token's query to score past rotated keys and blend past values. Because no later step reads old hidden states or old queries, the server discards them and stores only each block's rotated keys and unrotated values in GPU memory (VRAM) as the **KV cache**.

Each block keeps its own cache table. Block 1 projects normalized token embeddings, whereas Block 2 normalizes Block 1's context-mixed output and applies its own weights. In Llama 3.1 8B, all 32 blocks hold separate cached arrays for the same positions.

![Figure 5A. Each block stores its own rotated keys and values. At position three the same token has different cached vectors in the two blocks.](fig-5a.svg)

*Figure 5A.* After prefill, `" world"` occupies position 3 in both blocks, yet Block 1 and Block 2 store different key and value vectors.

The KV cache grows by a fixed amount for every prompt and reply token until generation reaches `STOP` or a length limit. Llama 3.1 8B curbs that growth with **Grouped Query Attention (GQA)**: instead of 32 separate key and value heads, groups of four query heads share one KV head, leaving 8 per block and cutting cache storage 4× (by 75%). Even then, storing `K` and `V` across 32 blocks of 8 heads at 128 `BF16` numbers each takes `128 KiB` per token before allocator overhead.

```math
2 \times 32 \times 8 \times 128 \times 2\,\mathrm{B} = 128\,\mathrm{KiB}
```

![Figure 5B. The cache grows linearly at 128 KiB per token. At 131,072 tokens, 16 GiB of cache exceeds 14.96 GiB of BF16 weights.](fig-5b.svg)

In Figure 5B, a single `131,072`-token sequence reaches `16 GiB`, crossing Llama 3.1 8B's `14.96 GiB` (`~16 GB`) BF16 weights line. Concurrent traffic multiplies that demand: active chats share one copy of the weights, whereas each chat keeps its own KV cache until `STOP` or a length limit, so 100 independent `8,192`-token chats sharing no cached prefixes need `100 GiB`.

## Decode: generating one token at a time

With the prompt cached, **decode** runs the same Transformer blocks on the single token chosen in the previous pass. In Decode 1, the server feeds prefill's `"!"` (ID `3`) back in at position 4, sending one embedding row (`[1, 4096]` in Llama 3.1 8B; `[1, 4]` in the toy) through every layer. Each block projects `Q`, `K`, and `V` for the new row, rotates `Q` and `K` with RoPE, appends `K` and `V` to its KV cache, and scores `Q` against all `N` keys now in that cache. With no future tokens left, prefill's `3 × 3` causal triangle flattens into an unmasked `1 × N` row (`1 × 4`, then `1 × 5`).

Unlike parallel prefill, decode is strictly sequential: Decode 2 cannot start until Decode 1 picks a token. Greedy decoding needs only the highest logit, not a majority, and the loop stops once `STOP` wins without running a pass for `STOP`, letting the server release the request's cache. Because Decode 1 emits a second `"!"`, Decode 2 enters Block 1 with the exact same embedding yet predicts `STOP`.

![Figure 6A. The third slot stays cached while its attention weight changes from 66.5 to 39.9 to 59.3 percent. The model emits two exclamation marks and stops.](fig-6a.svg)

*Figure 6A.* Follow the third column to see how much attention the latest token gives to `" world"`. Each decode pass adds one slot to the KV cache.

<details>
<summary>Attention weights, cache slots and outputs</summary>

| Pass and input | `1 "He"` | `2 "llo"` | **`3 " world"`** | `4 "!"` | `5 "!"` | Output (after Block 2) |
| --- | --- | --- | --- | --- | --- | --- |
| **Prefill recap** (`3` rows, `3×3` causal mask) | `9.0%` (`K V`) | `24.5%` (`K V`) | **`66.5%`** (`K V`) | open | open | Winner `!` `60.5%` (`.` `22.3%`, `STOP` `8.2%`) |
| **Decode 1 · Pos 4** (`"!" [0,0,0,2]`, `1×4` unmasked) | `5.4%` (cached) | `39.9%` (cached) | **`39.9%`** (cached) | `14.7%` (`+K V`) | open | Winner `!` `38.6%` (`logit 2.0`, `STOP` `31.6%` at `1.8`) |
| **Decode 2 · Pos 5** (same `"!" [0,0,0,2]`, `1×5` unmasked) | `8.7%` (cached) | `21.1%` (cached) | **`59.3%`** (cached) | `2.8%` (cached) | `8.1%` (`+K V`) | Done `STOP` `60.5%` (reply `"!!"`, cache released) |

</details>

In Figure 6A, Decode 1 picks a second `"!"` at `38.6%` because its logit (`2.0`) edges out `STOP` (`1.8`, `31.6%`), while `"llo"` and `" world"` tie at `39.9%` in Block 1.

Read down the highlighted `3 " world"` column to see why Decode 2 diverges. Both passes enter Block 1 as `[0, 0, 0, 2]` and cache the same value `[0, 0, 0, 3]` because RoPE skips `V`. With earlier scores fixed, adding a fifth key could only shrink earlier shares and preserve the tie. Instead, RoPE rotates the same raw query differently at position 5, changing $Q K^{\mathsf{T}}$ so `" world"` climbs to `59.3%` while `"llo"` falls to `21.1%`. That shifted Block 1 blend changes Block 2's input and position 5's new `Q`, `K`, and `V`; combined with Block 2's RoPE angle and fifth slot, it shifts the final logits so `STOP` wins at `60.5%`, ending the reply at `"!!"`.

### Verification: Decode 1 and Decode 2 toy numbers (Blocks 1-2, logits, and 5-slot KV cache)

| Quantity | Decode 1 · Pos 4 (RoPE offset 3) | Decode 2 · Pos 5 (RoPE offset 4) |
| --- | --- | --- |
| Block 1 input / `V` | `[0, 0, 0, 2]` · `V = [0, 0, 0, 3]` | `[0, 0, 0, 2]` · `V = [0, 0, 0, 3]` (identical) |
| Block 1 rotated `Q` / `K` | `Q [2, -1, 1, 0]` · `K [0, -1, 0, 1]` | `Q [1.922, 1.143, 1, 0.010]` · `K [0.841, -0.540, -0.010, 1]` |
| Block 1 scores -> weights | `[-0.5, 1.5, 1.5, 0.5]` -> `[5.4%, 39.9%, 39.9%, 14.7%]` | `[0.576, 1.461, 2.493, -0.566, 0.5]` -> `[8.7%, 21.1%, 59.3%, 2.8%, 8.1%]` |
| Block 2 input | `[0.176, -0.887, -1.004, 2.171]` | `[0.617, -1.103, -1.312, 2.123]` |
| Block 2 `V` (saved) | `[-0.640, 0.679, 0.092, 0.840]` | `[-0.771, 0.640, 0.218, 0.631]` (diverged) |
| Block 2 weights | `[29.1%, 22.3%, 32.1%, 16.5%]` | `[18.9%, 9.4%, 16.2%, 45.2%, 10.3%]` |
| Logits (ID `0..5`) | `[0, 0, 0, 2.0, 1.0, 1.8]` | `[0, 0, 0, 1.0, 2.0, 3.0]` |
| Probabilities | `!` `38.57%` · `STOP` `31.58%` · `.` `14.19%` | `STOP` `60.51%` · `.` `22.26%` · `!` `8.19%` |

## Inside the GPU: memory, tiles, and why decode feels slower

In our `"Hello world"` example, prefill processed all three prompt tokens together while each decode pass ran a single `"!"` through the same weights. The KV cache avoids recomputing the prompt, yet every block still needs its weights, and fetching them from main memory can take longer than the arithmetic.

On an NVIDIA H100 SXM, high-bandwidth memory (**HBM**, or VRAM) holds `80 GB` at up to `3.35 TB/s` peak bandwidth, shared **L2 cache** holds `50 MB`, and each of `132` **streaming multiprocessors (SMs)** pairs **Tensor Cores** with `256 KB` of L1/shared SRAM (up to `228 KB` shared) and a separate `256 KB` register file. Because Llama 3.1 8B's `14.96 GiB` (`~16 GB`) of BF16 weights dwarf on-chip memory, kernels stream small rectangles called **tiles** through L2 into the SMs. The Tensor Cores can read tiles directly from shared memory and keep partial sums in registers.

**FlashAttention** processes one tile of attention scores at a time. For each query, it tracks the highest score seen so far, a sum of exponentials, and a weighted sum of values. To keep the exponentials small, it subtracts the running maximum from each score before exponentiating. If a new tile raises the maximum, the kernel rescales both sums before adding the new contributions. After the last tile, it divides the weighted sum by the sum of exponentials. For an `N`-token prompt, this avoids writing either the full `N × N` score matrix or the probability matrix to HBM.

![Figure 7A. Weights, cached keys and values, and temporary activations reside in 80 GB of HBM. Tiles pass through 50 MB of shared L2 cache to 132 streaming multiprocessors. FlashAttention keeps intermediate scores on chip.](fig-7a.svg)

*Figure 7A.* On an H100 SXM, weights stay in HBM and stream in tiles through the 50 MB L2 cache into 132 SMs.

One block's `4096 × 4096` BF16 query matrix (`W_Q`, `32 MiB`) fits in L2 cache by itself. As the GPU works through 32 blocks and the output layer, new tiles displace earlier ones from L2. The GPU typically reloads most weights from HBM on each pass. What separates prefill from decode is how many token rows share each weight on a pass: all prompt rows are ready together, whereas each decode step supplies only one new row per sequence.

![Figure 7B. Prefill applies a 32 MiB projection to 1,000 rows. Decode uses one row and does a thousandth of the arithmetic with the same weights.](fig-7b.svg)

*Figure 7B.* For one sequence, Llama 3.1 8B uses the same `32 MiB` BF16 query matrix in both passes. FLOPs count floating-point operations.

<details>
<summary>Matrix dimensions, throughput and bottlenecks</summary>

| Aspect | Prefill (`1,000` tokens · TTFT) | Decode (`1` token · ITL in `ms/tok`) |
| --- | --- | --- |
| Input × weight shape | `[1000, 4096] × [4096, 4096]` (`32 MiB`) | `[1, 4096] × [4096, 4096]` (`same 32 MiB`) |
| Weight reuse | **1,000 rows / weight** | **1 row / weight** |
| Arithmetic | `33.6B FLOPs` | `33.6M FLOPs` |
| Typical Tensor Cores behavior | Busy | Underutilized |
| Typical HBM bus behavior | Headroom | Bottleneck |
| Typical limit | Often compute-bound -> drives TTFT | Often bandwidth-bound -> drives ITL |

*Batching (`[1, 4096] -> [B, 4096]`):* `B` requests share weight reads, while each sequence still reads its own KV cache.

</details>

In Figure 7B, both passes use the same `32 MiB` matrix, yet dropping from 1,000 rows to one cuts arithmetic a thousandfold (`33.6B` to `33.6M` FLOPs). Prefill reuses weight tiles on chip across 1,000 rows, so computation often dominates and drives **TTFT**. In single-sequence decode, each pass still needs nearly all of the model's `16 GB` of weights plus the growing KV cache, so HBM bandwidth often sets **ITL** (`ms/token`). Batching (`[B, 4096]`) lets `B` requests share weight reads. The GPU can produce more tokens per second overall, but each request adds computation and its own KV cache reads. As the batch grows, the wait between tokens for one user can stay flat or increase.

## Prerequisites, symbols, and definitions

### Helpful background before reading

Vectors and matrix shapes (`[rows, columns]`)
: A vector is an ordered list of numbers, such as `" world"`'s embedding `[0, 0, 2, 0]`. A matrix stacks rows into a grid: `[3, 4096]` means 3 rows (one per prompt token) and 4,096 numbers per row. Multiplying a `[3, 4]` matrix by a `[4, 6]` matrix yields `[3, 6]`.

Dot products and weighted sums
: A dot product multiplies matching entries of two equal-length lists and sums the products. For `" world"`'s query `[2, 0, 0, 0]` and `"llo"`'s key `[1, 0, 1, 0]`, the dot product is `2×1 + 0×0 + 0×1 + 0×0 = 2`. A weighted sum multiplies each vector by its weight and adds the results. In attention, the weights for each query sum to `100%`.

Exponentials ($e^x$) and root mean square (RMS)
: The constant `e` is about `2.718`. Raising `e` to any real number gives a positive result: $e^0 = 1$, larger inputs grow fast (`e^3 ≈ 20.1` vs. `e^2 ≈ 7.4`), and $e^{-\infty} = 0$. A vector's **root mean square** squares every entry, takes the average, and takes the square root, measuring its typical magnitude.

Bytes and memory units
: `int32` stores one integer in 4 bytes. `BF16` stores one binary floating-point value in 2 bytes. Binary units (`KiB`, `MiB`, `GiB`) scale by `1,024` (`1 GiB = 1,024 MiB`), whereas decimal units (`KB`, `MB`, `GB`) scale by `1,000`, so `14.96 GiB ≈ 16.06 GB`.

### Symbols and notation

| Symbol | Meaning |
| --- | --- |
| `[rows, cols]` | Array (tensor) dimensions, such as `[3, 4096]` (3 tokens by 4,096 numbers) or `[3, 32, 128]` (3 tokens, 32 heads, 128 numbers per head). |
| `W_Q`, `W_K`, `W_V`, `W_o` | Learned weight matrices in self-attention: query, key, value, and output projections. `W_gate`, `W_up`, and `W_down` are the SwiGLU MLP weight matrices. |
| $Q K^{\mathsf{T}}$ | Dot product between queries `Q` and transposed keys `Kᵀ` (flipping `K`'s rows into columns so every query row scores every key row). |
| `K (RoPE)` | A key vector after RoPE position rotation, saved inside the KV cache. |
| $\theta_i$, $2\theta_i$ | Pair $i$ rotates by $\theta_i$ radians per position in RoPE. Its angles for the first three tokens are $0$, $\theta_i$, and $2\theta_i$. |
| $\sqrt{d_{\mathrm{head}}}$ | Square root of one attention head's width ($\sqrt{4} = 2$ in the toy; $\sqrt{128}$ in Llama 3.1 8B), used to scale dot products before softmax. |
| `-∞` | Negative infinity; placed on future positions by the causal mask so $e^{-\infty} = 0$ (`0%` attention weight). |
| `⊙` | Element-wise multiplication: multiply matching entries of two equal-length lists (`[a, b] ⊙ [c, d] = [a×c, b×d]`). |
| $e^{z/T}$ | Unnormalized weight for logit `z` at temperature `T > 0`. Softmax divides it by the sum of all such weights. |
| `N`, `B` | Sequence length in tokens (`N`) and concurrent decode batch size in requests (`B`). |
| `≈` | Approximately equal to, shown when decimals are rounded for display. |

### Glossary of terms

Activation matrix
: Live per-request grid of numbers flowing between layers, distinct from shared frozen weights. ([Embeddings](#prefill-begins-text-tokens-and-embeddings))

Attention head
: Each head uses its own query to compute a weighted blend of values. The toy has one head of width 4. In Llama 3.1 8B, the 32 query heads each have width 128. Each group of four shares one set of keys and values. ([Transformer block](#inside-one-transformer-block))

Batching
: Processing `B` active decode requests together (`[B, 4096]`) so they share weight reads from HBM while each still reads its own KV cache. ([Inside the GPU](#inside-the-gpu-memory-tiles-and-why-decode-feels-slower))

Causal mask
: Rule setting attention scores for future positions to `-∞` before softmax so a token cannot peek ahead. ([Transformer block](#inside-one-transformer-block))

Decode
: Sequential generation phase that processes one newly generated token at a time using the KV cache until `STOP` or a length limit. ([Big picture](#how-a-reply-is-generated), [Decode](#decode-generating-one-token-at-a-time))

Embedding and embedding table
: An embedding is the numeric vector representing one token; the embedding table is the frozen lookup table holding one row per vocabulary entry. ([Embeddings](#prefill-begins-text-tokens-and-embeddings))

FlashAttention
: An attention kernel that processes scores in tiles. It keeps running sums for each query so it can discard each tile after use. ([Inside the GPU](#inside-the-gpu-memory-tiles-and-why-decode-feels-slower))

FLOPs
: Floating-point operations; a count of arithmetic work (`33.6B` for a 1,000-token `W_Q` prefill projection vs. `33.6M` for 1 decode token). ([Inside the GPU](#inside-the-gpu-memory-tiles-and-why-decode-feels-slower))

GQA (Grouped Query Attention)
: Attention design where groups of query heads share one key and value head; Llama 3.1 8B shares 8 KV heads across 32 query heads (4:1), cutting KV cache storage 75% compared with 32 KV heads. ([KV cache](#what-the-kv-cache-remembers))

Greedy decoding
: Selection rule that skips sampling and picks the token ID with the highest raw logit. ([Logits and sampling](#choosing-the-first-token-logits-softmax-and-sampling))

HBM (VRAM)
: High-bandwidth GPU main memory (`80 GB` on an H100 SXM) holding frozen weights, per-request KV caches, and temporary activations. ([Inside the GPU](#inside-the-gpu-memory-tiles-and-why-decode-feels-slower))

ITL (inter-token latency)
: Time between consecutive visible output tokens during decode, measured in `ms/token`; often paced by HBM bandwidth for a single sequence. ([Big picture](#how-a-reply-is-generated), [Inside the GPU](#inside-the-gpu-memory-tiles-and-why-decode-feels-slower))

KV cache
: Per-block GPU memory storing past rotated keys (`K`) and unrotated values (`V`) so decode steps attend to earlier tokens without recomputing them. ([KV cache](#what-the-kv-cache-remembers))

L2 cache
: On-chip GPU cache shared across all SMs (`50 MB` on an H100 SXM), faster than HBM but too small to hold Llama 3.1 8B's `~16 GB` of weights. ([Inside the GPU](#inside-the-gpu-memory-tiles-and-why-decode-feels-slower))

LM head
: Final learned matrix multiplying the last token's normalized vector to produce one raw logit per vocabulary token. ([Logits and sampling](#choosing-the-first-token-logits-softmax-and-sampling))

Logit
: One unbounded raw score per vocabulary token output by the LM head; can be zero or negative and ranks candidates before softmax. ([Logits and sampling](#choosing-the-first-token-logits-softmax-and-sampling))

Prefill
: First GPU phase that processes all prompt tokens in parallel, populates the KV cache, and predicts the first reply token. ([Big picture](#how-a-reply-is-generated), [Embeddings](#prefill-begins-text-tokens-and-embeddings))

Query (`Q`), Key (`K`), Value (`V`)
: Three projections of each token inside self-attention: `Q` searches for matches, `K` advertises what matches, and `V` supplies the content blended into the output. ([Transformer block](#inside-one-transformer-block))

Residual stream
: Running sum carried through every Transformer block, onto which self-attention and MLP updates are added instead of overwriting earlier values. ([Transformer block](#inside-one-transformer-block))

RMSNorm
: Root Mean Square Normalization; rescales a copy of each row using its root mean square and learned scale factors so branch inputs stay on a steady scale. ([Transformer block](#inside-one-transformer-block))

RoPE (Rotary Position Embeddings)
: Rotates each coordinate pair in `Q` and `K` at its own rate so scores reflect relative token positions. The values `V` stay unrotated. ([Transformer block](#inside-one-transformer-block), [Decode](#decode-generating-one-token-at-a-time))

Sampling
: Picking a token ID at random in proportion to post-softmax probabilities, often after temperature scaling and Top-k or Top-p filtering. ([Logits and sampling](#choosing-the-first-token-logits-softmax-and-sampling))

Self-attention
: Step where each token scores its query against current and earlier keys, converts scores to weights with softmax, and blends value vectors. ([Transformer block](#inside-one-transformer-block))

SM (streaming multiprocessor)
: One of the GPU's parallel compute cores (`132` on an H100 SXM), containing L1/shared SRAM, a register file, and Tensor Cores. ([Inside the GPU](#inside-the-gpu-memory-tiles-and-why-decode-feels-slower))

Softmax
: Exponentiates each score and divides by the sum of the exponentials. The weights sum to `100%` across positions in attention or across tokens in the vocabulary. A position masked with `-∞` gets zero weight. ([Transformer block](#inside-one-transformer-block), [Logits and sampling](#choosing-the-first-token-logits-softmax-and-sampling))

SRAM and register file
: Small, fast on-chip memory inside each SM (on H100 SXM: `256 KB` of L1/shared SRAM with up to `228 KB` shared, plus a separate `256 KB` register file) holding active tiles during computation. ([Inside the GPU](#inside-the-gpu-memory-tiles-and-why-decode-feels-slower))

SwiGLU MLP and SiLU
: SwiGLU transforms each token row independently. It computes `SiLU(gate) ⊙ up` and projects the product back to the original width with `W_down`. For each input `z`, SiLU returns `z × sigmoid(z)`. ([Transformer block](#inside-one-transformer-block))

Temperature (`T`)
: Divisor applied to logits before output softmax ($e^{z/T}$); lower `T` concentrates probability on top scores, higher `T` spreads it more evenly. ([Logits and sampling](#choosing-the-first-token-logits-softmax-and-sampling))

Tensor Cores
: Dedicated matrix-multiply units inside each SM that process weight and activation tiles. ([Inside the GPU](#inside-the-gpu-memory-tiles-and-why-decode-feels-slower))

Tile
: Small rectangular slice of a weight or activation matrix streamed from HBM through L2 into an SM for Tensor Core math. ([Inside the GPU](#inside-the-gpu-memory-tiles-and-why-decode-feels-slower))

Token, tokenizer, and token ID
: A token is a piece of text from a fixed vocabulary (often keeping a leading space, such as `" world"`). The tokenizer splits text into tokens and assigns each a zero-based integer ID. ([Big picture](#how-a-reply-is-generated), [Embeddings](#prefill-begins-text-tokens-and-embeddings))

Top-k and Top-p
: Pre-sampling filters that trim low-probability tail tokens and rescale survivors to `100%`: Top-k keeps the `k` highest-probability tokens; Top-p keeps the smallest top set whose pre-filter probabilities reach at least `p`. ([Logits and sampling](#choosing-the-first-token-logits-softmax-and-sampling))

Transformer block (layer)
: One repeating processing unit (32 in Llama 3.1 8B, 2 in the toy) combining RMSNorm, self-attention, SwiGLU MLP, and two residual additions. ([Transformer block](#inside-one-transformer-block))

TTFT (time to first token)
: Wait from submitting a prompt until the first reply token appears; includes prefill and often becomes compute-bound on long prompts. ([Big picture](#how-a-reply-is-generated), [Inside the GPU](#inside-the-gpu-memory-tiles-and-why-decode-feels-slower))

Weights (parameters)
: Fixed numbers learned during training (or hand-picked in our toy model) that stay resident in GPU memory and are shared across requests. ([Big picture](#how-a-reply-is-generated))
