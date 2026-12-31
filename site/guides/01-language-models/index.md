# How an LLM Generates a Reply

Follow a single prompt from tokens and Transformer blocks through logits, the KV cache, sequential decode, and GPU memory bottlenecks.

> **Before you read:** Helpful background includes matrix shapes (`[rows, columns]`), dot products, weighted sums, exponentials (`e^x`), and memory units (`BF16`, `KiB` vs. `GB`). Jump to [Prerequisites, symbols, and definitions](#prerequisites-symbols-and-definitions) at the end anytime.

## How a reply is generated

When you send `"Hello world"` to a language model and see `"!!"` appear, the model does not write the whole reply at once. It predicts one **token** (a word, fragment, or punctuation mark) per pass, feeding that token back until it selects a hidden `STOP` token that ends the reply without printing.

Before your request arrives, the server has usually loaded the model's parameters, called **weights**, into GPU memory so many requests share them. Our toy model uses hand-picked weights across 2 processing blocks, while **Llama 3.1 8B** learned about eight billion weights across 32 blocks during training.

Once the CPU splits your prompt into token IDs, the GPU runs those frozen weights in two phases. First, **prefill** processes all prompt tokens in parallel, saves information about the prompt, and predicts the first `"!"`. The wait from submission until that token appears is **time to first token (TTFT)**. Then **decode** processes one generated token at a time using saved context, extending that context with each pass; the time between consecutive visible tokens is **inter-token latency (ITL)**.

```text
Figure 1A · One Request, Three Model Passes
IN "Hello world" -> OUT "!!" (1 token/pass)

              [ Same Frozen Model Weights in GPU Memory (reused on every GPU pass) ]
                                 |                      |                      |
                                 v                      v                      v
[ Submit · CPU ]     [ Prefill · GPU ]       [ Decode 1 · GPU ]      [ Decode 2 · GPU ]
"Hello world"   ---> Process all 3 prompt    Process 1st ! with      Process 2nd ! with
Toy IDs [0,1,2]      tokens together         saved context           saved context
                     Pick token -> !         Pick token -> !         Pick token -> STOP

Saved context:       Saves prompt         |  Reads prompt,        |  Reads prompt + 1st !
(Part 5)                                     adds 1st !

Timing: |<----------- TTFT ----------->|  |<------- ITL ------->|    Visible reply: "!!"
          Submit -> first "!" appears       1st "!" -> 2nd "!"

Toy model:    2 blocks, 4 numbers/token ("He", "llo", " world" -> "!!")
Llama 3.1 8B: 32 blocks, 4,096 numbers/token, ~16 GB of 16-bit weights
```

*Figure 1A.* Prefill picks the first `!`, Decode 1 feeds it back to produce the second `!`, and Decode 2 reads that token with the updated context to select `STOP`.

## Prefill begins: text, tokens, and embeddings

Transformer layers operate on numeric matrices rather than raw text, so the CPU runs a **tokenizer** before GPU prefill begins. It splits your prompt into pieces from a fixed vocabulary and assigns each a zero-based integer ID. In our toy vocabulary, `" world"` (including the leading space before `world`) maps to ID `2`. That ID carries no numerical meaning; it only names a row index.

On the GPU, each ID selects one row from the model's frozen **embedding table** with no matrix multiplication. That row is the token's **embedding**, a list of numbers representing the token, and a repeated ID fetches the same row at any position. Stacking those rows in prompt order builds the **activation matrix**, the live per-request values entering the first Transformer block.

![Each token ID selects one row of the embedding table.](tokens.mmd)

```text
Figure 2A · From Token IDs to Embeddings (CPU -> GPU)
3 tokens · BF16 outputs · Toy [3, 4] (24 B) · Llama [3, 4096] (24 KiB)

Tokenize (CPU)          CPU | GPU     Look Up Rows (GPU)               Stack Matrix (GPU)
"Hello world"                         Frozen table [6, 4] BF16         Activations [3, 4] BF16 · 24 B
  "He"     -> 0    -- [3] int32 -->   0: [2, 0, 0, 0]   -- row   -->   "He":     [2, 0, 0, 0]
  "llo"    -> 1       12 B total      1: [0, 2, 0, 0]     lookup       "llo":    [0, 2, 0, 0]
  " world" -> 2                       2: [0, 0, 2, 0]   (no matmul)    " world": [0, 0, 2, 0]
(space stays on " world")             rows 3-5 (!, ., STOP) unread     3 rows x 4 numbers -> Block 1

Llama 3.1 8B (same 3-token count for comparison):
Table [128,256 x 4,096]: 1,002 MiB (~1.05 GB)  ·  3 selected rows [3, 4096]: 24 KiB
```

In Figure 2A, our toy splits `"Hello"` into `"He"` and `"llo"` and uses sparse four-number rows for hand math. Llama 3.1 8B learns dense 4,096-number rows in 2-byte `BF16` floating-point format across 128,256 tokens, so three tokens pull just `24 KiB` from a `1,002 MiB` (`~1.05 GB`) table and leave nearly all of it unread. The comparison band holds the count at three, since a real tokenizer and chat template can change it.

## Inside one Transformer block

The embedding for `" world"` depends only on its token ID. By the end of the first **Transformer block** (or layer), its row also carries context from `"He"` and `"llo"`. Every block takes a `[3, 4096]` activation matrix (`[3, 4]` in the toy) and outputs the same shape, adding two sequential updates onto a running **residual stream** rather than overwriting earlier work.

Before **self-attention**, **RMSNorm** rescales a copy of each row using its root mean square and learned scale factors, keeping branch inputs steady while leaving the stream unnormalized. Attention uses those normalized rows to mix information from the current and earlier positions, and the block adds the result back to the incoming row to form a first sum.

A second RMSNorm rescales that first sum for the **SwiGLU feed-forward network (MLP)**, which transforms each row independently. Two learned matrices widen each row into `gate` and `up` vectors (`4,096` to `14,336` in Llama 3.1 8B; `4` to `6` in the toy). The **SiLU** function turns `gate` into continuous weights that scale `up` entry by entry (`⊙`), and `W_down` projects back to add onto the first sum.

```text
Figure 3A · Two Updates Per Block (Pure Prefill)
Left spine = running residual sum

  IN [3, 4096]
       |
       +-----> [ RMSNorm 1 ] ---> [ Self-Attention + W_o ]  (zoomed in Figure 3B)
       |                                     |
       v                                     | Attention update [3, 4096]
      (+) <----------------------------------+
       |
       |  First sum [3, 4096]
       |  Toy · " world": [0.729, -0.954, 0.638, -0.019]
       |
       +-----> [ RMSNorm 2 ] -+-> [ x W_gate -> SiLU ] -+  (8B [3, 14336] · Toy [3, 6])
       |                      |                         v
       |                      +-> [ x W_up           ] -> (⊙) -> [ x W_down -> [3, 4096] ]
       v                                                                   |
      (+) <----------------------------------------------------------------+ MLP update
       |
       v
  OUT [3, 4096]

Llama 3.1 8B (x32 blocks): [ Block 1 ] -> [ Block 2 ] -> ... -> [ Block 32 ]  (all [3, 4096])
Toy (2 blocks) · " world" hidden row:
  Embed [0, 0, 2, 0] -> B1 [0.842, -0.279, 0.715, 0.105] -> B2 [0.248, -0.879, 0.959, 0.256]
```

*Figure 3A.* The toy model runs two blocks and Llama 3.1 8B runs 32, each using its own learned weights to shift `" world"`.

Self-attention is where token positions interact. In our toy block's single **attention head**, three learned matrices (`W_Q`, `W_K`, and `W_V`) project each normalized row into three views. Consider how `"llo"` contributes to `" world"`:

**Query (`Q`)**\
The vector `" world"` uses to search for matches.

**Key (`K`)**\
The vector `"llo"` advertises for comparison with that query.

**Value (`V`)**\
The information `"llo"` contributes to the blend.

To score each pair, the head takes a **dot product** (`Q · Kᵀ`), multiplying matching entries and summing them. Because dot products ignore word order on their own, **Rotary Position Embeddings (RoPE)** first rotate coordinate pairs in `Q` and `K` by an angle tied to position (`0`, `θ`, `2θ` across `"He"`, `"llo"`, and `" world"`), making scores reflect relative distance. `V` carries content rather than match scores, so it stays unrotated.

The head divides scores by the square root of its width, `√d_head` (`√4 = 2` here), to keep values steady, then applies a **causal mask** setting future positions to `-∞`. **Attention softmax** raises `e` to each score and divides by the row total so allowed weights sum to `100%`, while masked cells drop to `0%` because `e^(-∞) = 0`. Finally, each position sums its weighted `V` vectors and multiplies by `W_o` to form the update returning to Figure 3A's first `+`.

```text
Figure 3B · Inside Self-Attention + W_o (Toy · Block 1 · One Head)
All 3 rows run in parallel · spotlight on " world"

Q · Queries (x W_Q, RoPE 0, θ, 2θ)   K · Keys (x W_K, RoPE)     V · Values (x W_V, no RoPE)
Spotlight " world" (rotated):        "He":     [0, 1, 0, 1]     "He":     [1, 0, 0, 0]
Q_world = [2, 0, 0, 0]               "llo":    [1, 0, 1, 0]     "llo":    [0, 2, 0, 0]
                                     " world": [2, 1, 0, 0]     " world": [0, 0, 3, 0]

Score, Causal Mask & Softmax                           Blend Values & Project W_o (for " world")
" world": Q · Kᵀ / √4 = [0, 2, 4] / 2 = [0, 1, 2]      0.09003 x [1, 0, 0, 0]  ("He")
Future scores masked to -∞ before softmax -> 0%        0.24473 x [0, 2, 0, 0]  ("llo")
                                                       0.66524 x [0, 0, 3, 0]  (" world")
            "He"     "llo"   " world"                  -----------------------------------------
  "He"     100.0%     0%       0%   (masked)           Sum ≈ [0.090, 0.489, 1.996, 0]
  "llo"     73.1%    26.9%     0%   (masked)                         |
  " world"   9.0%    24.5%    66.5%                                  v
                                                       x W_o -> [0.729, -0.954, -1.362, -0.019]
                                                       Returns to the first + in Figure 3A

Llama 3.1 8B Scaling · 32 Query Heads, 8 KV Heads:
Q [3, 32, 128] · K, V each [3, 8, 128] (4 Q share 1 KV, explained in KV Cache) · /√128 · Join 32 heads -> [3, 4096] -> x W_o
```

In Figure 3B's bottom row for `" world"`, `"He"` scores `0` yet earns `9.0%` because `e^0 = 1`. Using the five-decimal weights shown on the right, `"llo"` contributes `0.24473 × 2 ≈ 0.489` to the blend's second slot. After `W_o` mixes all four entries, its third entry enters Figure 3A's first `+`, where `2 + (-1.362) = 0.638` gives the first residual sum. In Llama 3.1 8B below, 32 query heads divide scores by `√128`, join 32 separate 128-number blends into `[3, 4096]`, and multiply by `W_o`; the KV cache section explains why four query heads share one key and value head.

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

The previous section used softmax to weight prompt positions; here **output softmax** turns logits into next-token probabilities totaling `100%`. For each logit `z`, it computes `e^(z/T)` using a **temperature (`T`)** setting and divides by the total across the vocabulary. At `T = 1.0`, a score of `3.0` is about 2.7 times as likely as `2.0`; lowering `T` widens scaled gaps to favor top scores, while raising it flattens the spread.

**Sampling** picks one ID at random by laying probabilities along a ribbon from `0` to `1` and selecting whichever token a uniform draw `u` lands on. Before drawing `u`, **Top-k** can keep only the `k` most likely tokens, or **Top-p** can keep the smallest top set reaching cumulative probability `p`, rescaling the survivors to `100%`.

```text
Figure 4A · From the Last Prompt Row to One Token ID (Canonical ID Order)
Toy [3, 4] -> [1, 4] -> 6 logits -> 1 ID

[ Slice last row (" world") ] -> [ Final RMSNorm ] -> [ x LM Head ]
  Toy [1, 4] · 8B [1, 4096]        [0.367, -1.304,      Llama 8B [4096, 128256]
                                    1.422,  0.379]      Toy [4, 6]
```

| Token ID | Raw logit | Softmax (`T = 1.0`, before filtering) | Cumulative ribbon (`T = 1.0`) | Softmax (`T = 0.5`) | After `Top-p 0.80` (rescaled) |
| --- | --- | --- | --- | --- | --- |
| `#0 "He"` | `0.0` | `3.0%` | `0.000-0.030` | `0.2%` | cut |
| `#1 "llo"` | `0.0` | `3.0%` | `0.030-0.060` | `0.2%` | cut |
| `#2 " world"` | `0.0` | `3.0%` | `0.060-0.090` | `0.2%` | cut |
| `#3 "!"` | `3.0` | `60.5%` | `0.090-0.695` | `86.1%` | `73.1%` |
| `#4 "."` | `2.0` | `22.3%` | `0.695-0.918` | `11.7%` | `26.9%` |
| `#5 STOP` | `1.0` | `8.2%` | `0.918-1.000` | `1.6%` | cut |

*Selection outcomes:* **Greedy (walkthrough)** picks the highest raw logit (`3.0`), returning `ID 3 ("!")` without running softmax. **Sampling (`All, T = 1.0`)** with a uniform draw of `u = 0.80` lands inside `0.695-0.918`, returning `ID 4 (".")`.

In Figure 4A, `"!"` leads at `60.5%`, while zero-logit tokens still receive `3.0%` each because `e^0 = 1`. Even so, `u = 0.80` lands on `"."`, showing why a favorite can lose under sampling. Compare two parameter changes against the table above:

1. Lowering `T` from `1.0` to `0.5` with all tokens active expands `"!"` to `86.1%` (`0.006-0.867`), covering the `0.80` marker so `"!"` replaces `"."` as the sampled pick.
2. Keeping `T = 1.0`, **Top-k 3** retains `"!"`, `"."`, and `STOP` (`91.0%` combined before rescaling), whereas **Top-p 0.80** drops `STOP` because the pre-filter softmax probabilities for `"!"` (`60.5%`) and `"."` (`22.3%`) already sum to `82.8%`, rescaling those two survivors to `73.1%` and `26.9%`.

![Each choice extends the input for the next prediction.](decoding.excalidraw)

Our walkthrough follows the greedy choice, `"!"` (ID `3`). Next, the model reuses the prompt's keys and values instead of running `"Hello world"` through the blocks again.

## What the KV cache remembers

Generating a second token does not require recomputing `"He"`, `"llo"`, and `" world"` from scratch. Because causal masking hides future tokens and each token's RoPE angle depends only on its own position, appending later tokens keeps earlier hidden states, queries, keys, and values mathematically unchanged in every block. Future steps still attend to those positions, using each new token's query to score past rotated keys and blend past values. Because no later step reads old hidden states or old queries, the server discards them and stores only each block's rotated keys and unrotated values in GPU memory (VRAM) as the **KV cache**.

Each block keeps its own cache table. Block 1 projects normalized token embeddings, whereas Block 2 normalizes Block 1's context-mixed output and applies its own weights. In Llama 3.1 8B, all 32 blocks hold separate cached arrays for the same positions.

```text
Figure 5A · Inside the Cache After Prefill
K and V each · Toy [3, 4] · Llama 3.1 8B [3, 8, 128] per block

  [ x ] Rotated Q -> Score keys -> Discard      (each future token creates its own query)
  [ ✓ ] Rotated K + V -> Save & Reuse           (unchanged as tokens append; read by future queries)

Block 1 KV Cache (3 filled · normalized embeddings)   Block 2 KV Cache (3 filled · normalized Block 1 output)
Slots: [ 1 "He" ] [ 2 "llo" ] [ 3 " world" ]          Slots: [ 1 "He" ] [ 2 "llo" ] [ 3 " world" ]
Spotlight · Pos 3 (" world") in Block 1:              Same token · Pos 3 (" world") in Block 2:
  K (RoPE) = [2, 1, 0, 0]                               K (RoPE) = [0.580, 0.240, 0.030, 0.676]
  V        = [0, 0, 3, 0]                               V        = [-1.132, 1.722, 0.826, 0.991]
```

*Figure 5A.* After prefill, `" world"` occupies position 3 in both blocks, yet Block 1 and Block 2 store different key and value vectors.

The KV cache grows by a fixed amount for every prompt and reply token until generation reaches `STOP` or a length limit. Llama 3.1 8B curbs that growth with **Grouped Query Attention (GQA)**: instead of 32 separate key and value heads, groups of four query heads share one KV head, leaving 8 per block and cutting cache storage 4× (by 75%). Even then, storing `K` and `V` across 32 blocks of 8 heads at 128 `BF16` numbers each takes `128 KiB` per token before allocator overhead.

```text
Figure 5B · KV Cache Size by Sequence Length (Llama 3.1 8B · Linear Scale)
One sequence · BF16 · excludes allocator overhead

2 (K, V) x 32 blocks x 8 KV heads (GQA) x 128 numbers x 2 B (BF16) = 131,072 B = 128 KiB / token

   8,192 tok | ##                                           |  1 GiB
  32,768 tok | ########                                     |  4 GiB
  65,536 tok | ################                             |  8 GiB
 131,072 tok | #############################|###            | 16 GiB (> weights)
                                            ^
                      8B BF16 weights ≈ 14.96 GiB (~16 GB)

Short prompts: 512 tok = 64 MiB · 4,096 tok = 512 MiB (one sequence, raw BF16)
```

In Figure 5B, a single `131,072`-token sequence reaches `16 GiB`, crossing Llama 3.1 8B's `14.96 GiB` (`~16 GB`) BF16 weights line. Concurrent traffic multiplies that demand: active chats share one copy of the weights, whereas each chat keeps its own KV cache until `STOP` or a length limit, so 100 independent `8,192`-token chats sharing no cached prefixes need `100 GiB`.

## Decode: generating one token at a time

With the prompt cached, **decode** runs the same Transformer blocks on the single token chosen in the previous pass. In Decode 1, the server feeds prefill's `"!"` (ID `3`) back in at position 4, sending one embedding row (`[1, 4096]` in Llama 3.1 8B; `[1, 4]` in the toy) through every layer. Each block projects `Q`, `K`, and `V` for the new row, rotates `Q` and `K` with RoPE, appends `K` and `V` to its KV cache, and scores `Q` against all `N` keys now in that cache. With no future tokens left, prefill's `3 × 3` causal triangle flattens into an unmasked `1 × N` row (`1 × 4`, then `1 × 5`).

Unlike parallel prefill, decode is strictly sequential: Decode 2 cannot start until Decode 1 picks a token. Greedy decoding needs only the highest logit, not a majority, and the loop stops once `STOP` wins without running a pass for `STOP`, letting the server release the request's cache. Because Decode 1 emits a second `"!"`, Decode 2 enters Block 1 with the exact same embedding yet predicts `STOP`.

*Figure 6A · Block 1 attention and KV cache across three passes (`IN [1, 4096] + KV -> OUT next ID (+1 KV slot)`). Follow column `3 " world"` down.*

| Pass and input | `1 "He"` | `2 "llo"` | **`3 " world"`** | `4 "!"` | `5 "!"` | Output (after Block 2) |
| --- | --- | --- | --- | --- | --- | --- |
| **Prefill recap** (`3` rows, `3×3` causal mask) | `9.0%` (`K V`) | `24.5%` (`K V`) | **`66.5%`** (`K V`) | open | open | Winner `!` `60.5%` (`.` `22.3%`, `STOP` `8.2%`) |
| **Decode 1 · Pos 4** (`"!" [0,0,0,2]`, `1×4` unmasked) | `5.4%` (cached) | `39.9%` (cached) | **`39.9%`** (cached) | `14.7%` (`+K V`) | open | Winner `!` `38.6%` (`logit 2.0`, `STOP` `31.6%` at `1.8`) |
| **Decode 2 · Pos 5** (same `"!" [0,0,0,2]`, `1×5` unmasked) | `8.7%` (cached) | `21.1%` (cached) | **`59.3%`** (cached) | `2.8%` (cached) | `8.1%` (`+K V`) | Done `STOP` `60.5%` (reply `"!!"`, cache released) |

In Figure 6A, Decode 1 picks a second `"!"` at `38.6%` because its logit (`2.0`) edges out `STOP` (`1.8`, `31.6%`), while `"llo"` and `" world"` tie at `39.9%` in Block 1.

Read down the highlighted `3 " world"` column to see why Decode 2 diverges. Both passes enter Block 1 as `[0, 0, 0, 2]` and cache the same value `[0, 0, 0, 3]` because RoPE skips `V`. With earlier scores fixed, adding a fifth key could only shrink earlier shares and preserve the tie. Instead, RoPE rotates the same raw query differently at position 5, changing `Q · Kᵀ` so `" world"` climbs to `59.3%` while `"llo"` falls to `21.1%`. That shifted Block 1 blend changes Block 2's input and position 5's new `Q`, `K`, and `V`; combined with Block 2's RoPE angle and fifth slot, it shifts the final logits so `STOP` wins at `60.5%`, ending the reply at `"!!"`.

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

On an NVIDIA H100 SXM, high-bandwidth memory (**HBM**, or VRAM) holds `80 GB` at up to `3.35 TB/s` peak bandwidth, shared **L2 cache** holds `50 MB`, and each of `132` **streaming multiprocessors (SMs)** pairs **Tensor Cores** with `256 KB` of L1/shared SRAM (up to `228 KB` shared) and a separate `256 KB` register file. Because Llama 3.1 8B's `14.96 GiB` (`~16 GB`) of BF16 weights dwarfs on-chip memory, kernels stream small rectangles called **tiles** through L2 into the SMs. For an `N`-token prompt, **FlashAttention** computes score tiles in SRAM, updates softmax weights and a running weighted sum of values on chip, and writes final outputs without storing the full `N × N` score matrix in HBM.

```text
Figure 7A · Where Numbers Travel (Example: NVIDIA H100 SXM)
Large & slower (left) -> Tiny & fast (right)

[ HBM / VRAM: 80 GB · 3.35 TB/s ]           [ L2 Cache ]        [ Inside One SM (x132, on-chip) ]
  - Frozen Weights: 14.96 GiB (~16 GB)  <--  50 MB shared  -->   L1/Shared SRAM: 256 KB (<=228 KB shared)
    BF16 · dwarfs 50 MB L2              tiles across SMs         Register File:  256 KB (separate)
  - Per-Request KV Cache (grows/token)                           Tensor Cores:   Matrix tile math
  - Temporary Activations                                        (<-> direct tiled operands & FP32 accum.)

FlashAttention (on-chip SRAM):
  Score tile -> Update softmax weights -> Update running weighted sum -> Write output
  (Avoids storing the full N x N score matrix in HBM)
```

*Figure 7A.* On an H100 SXM, weights stay in HBM and stream in tiles through the 50 MB L2 cache into 132 SMs.

One block's `4096 × 4096` BF16 query matrix (`W_Q`, `32 MiB`) fits in L2 cache by itself, but cycling through all 32 blocks and the output layer evicts L2, so the GPU typically reloads most weights from HBM on each pass. What separates prefill from decode is how many token rows share each weight on a pass: all prompt rows are ready together, whereas each decode step supplies only one new row per sequence.

*Figure 7B · Same weights, different reuse (Llama 3.1 8B · one BF16 `W_Q` matrix of `32 MiB` · single sequence; FLOPs = floating-point operations).*

| Aspect | Prefill (`1,000` tokens · TTFT) | Decode (`1` token · ITL in `ms/tok`) |
| --- | --- | --- |
| Input × weight shape | `[1000, 4096] × [4096, 4096]` (`32 MiB`) | `[1, 4096] × [4096, 4096]` (`same 32 MiB`) |
| Weight reuse | **1,000 rows / weight** | **1 row / weight** |
| Arithmetic | `33.6B FLOPs` | `33.6M FLOPs` |
| Typical Tensor Cores behavior | Busy | Underutilized |
| Typical HBM bus behavior | Headroom | Bottleneck |
| Typical limit | Often compute-bound -> drives TTFT | Often bandwidth-bound -> drives ITL |

*Batching (`[1, 4096] -> [B, 4096]`):* `B` requests share weight reads, while each sequence still reads its own KV cache.

In Figure 7B, both cards show the same `32 MiB` matrix, yet dropping from 1,000 rows to one cuts arithmetic a thousandfold (`33.6B` to `33.6M` FLOPs). Prefill reuses weight tiles on chip across 1,000 rows, so computation often dominates and drives **TTFT**. In single-sequence decode, each pass still needs nearly all of the model's `16 GB` of weights plus the growing KV cache, so HBM bandwidth often sets **ITL** (`ms/token`). Batching (`[B, 4096]`) shares weight reads across `B` users to lift aggregate throughput, but each user adds separate KV cache reads, so individual ITL does not necessarily drop.

## Prerequisites, symbols, and definitions

### Helpful prerequisites before reading

**Vectors and matrix shapes (`[rows, columns]`)**\
A vector is an ordered list of numbers, such as `[0, 0, 2, 0]` (length 4). A 2D matrix stacks vectors as rows: `[3, 4096]` means 3 rows (one per token) and 4,096 numbers per row. Multiplying a `[3, 4]` matrix by a `[4, 6]` matrix yields a `[3, 6]` matrix.

**Dot products and weighted sums**\
A dot product multiplies matching entries of two same-length lists and adds the results (`[2, 0] · [1, 3] = 2×1 + 0×3 = 2`). A weighted sum scales several vectors by percentages totaling `100%` and adds them into one blended vector.

**Exponentials (`e^x`)**\
The constant `e` is about `2.718`. Raising `e` to any real number gives a positive result: `e^0 = 1`, larger inputs grow fast (`e^3 ≈ 20.1` vs. `e^2 ≈ 7.4`), and `e^(-∞) = 0`.

**Bytes and memory units**\
`int32` uses 4 bytes per integer; `BF16` (16-bit brain floating point) uses 2 bytes per number. Binary units (`KiB`, `MiB`, `GiB`) scale by 1,024, whereas decimal units (`KB`, `MB`, `GB`) scale by 1,000, so `14.96 GiB ≈ 16.06 GB`.

### Symbols and notation used in this guide

| Symbol | Meaning |
| --- | --- |
| `" world"` | Leading space kept inside the token. Tokenizers commonly attach spaces to the start of the next word, so `"Hello world"` splits into `"He"`, `"llo"`, and `" world"`. |
| `[rows, cols]` | Array (tensor) dimensions, such as `[3, 4096]` (3 tokens by 4,096 numbers) or `[3, 32, 128]` (3 tokens, 32 heads, 128 numbers per head). |
| `W_Q`, `W_K`, `W_V`, `W_o` | Learned weight matrices in self-attention: query, key, value, and output projections. `W_gate`, `W_up`, and `W_down` are the SwiGLU MLP weight matrices. |
| `Q · Kᵀ` | Dot product between queries `Q` and transposed keys `Kᵀ` (flipping `K`'s rows into columns so every query row scores every key row). |
| `θ`, `2θ` | Greek letter theta representing rotation angles in RoPE: `0` for position 1, `θ` for position 2, `2θ` for position 3. |
| `√d_head` | Square root of one attention head's width (`√4 = 2` in the toy; `√128` in Llama 3.1 8B), used to scale dot products before softmax. |
| `-∞` | Negative infinity; placed on future positions by the causal mask so `e^(-∞) = 0` (`0%` attention weight). |
| `⊙` | Element-wise multiplication: multiply matching entries of two equal-length lists (`[a, b] ⊙ [c, d] = [a×c, b×d]`). |
| `e^(z/T)` | Softmax weight for raw logit `z` divided by temperature `T`. |
| `≈` | Approximately equal to, used when decimals are rounded for display. |

### Key terms in pipeline order

**Token, tokenizer, and token ID**\
A token is a piece of text (word, subword, or punctuation) from a fixed vocabulary. The tokenizer splits input text into tokens and assigns each a zero-based integer ID.

**Weights (parameters)**\
Fixed numbers learned during training (or hand-picked in our toy model) that stay in GPU memory and are shared across requests.

**Embedding and embedding table**\
An embedding is the list of numbers representing one token. The embedding table is a frozen lookup table storing one row per vocabulary entry.

**Activation matrix**\
The live per-request grid of numbers flowing through the model's layers (distinct from shared frozen weights).

**Transformer block (layer) and residual stream**\
One repeating processing block (32 in Llama 3.1 8B, 2 in the toy) that adds self-attention and MLP updates onto a running sum called the residual stream.

**RMSNorm**\
Root Mean Square Normalization; rescales a copy of each row using its root mean square and learned scale factors so layer inputs stay on a steady scale.

**Self-attention and attention head**\
The step where each position compares its Query (`Q`) against allowed Keys (`K`) to compute weights and blend Values (`V`). Multi-head attention runs several heads in parallel.

**RoPE (Rotary Position Embeddings)**\
Rotates pairs of entries in `Q` and `K` by position-dependent angles so attention scores reflect relative token distance.

**Causal mask**\
Prevents tokens from attending to future positions by setting future attention scores to `-∞` before softmax.

**SwiGLU MLP and SiLU**\
A feed-forward network transforming each row independently: two projections widen each row into `gate` and `up`, the smooth `SiLU` curve scales `gate`, both multiply entry-by-entry (`⊙`), and `W_down` projects back.

**LM head and logits**\
The final projection matrix that turns the last token's vector into one unbounded raw score (logit) per vocabulary entry.

**Softmax and temperature (`T`)**\
Softmax converts raw scores into probabilities summing to `100%`. Lowering `T` sharpens top candidates; raising `T` flattens the spread.

**Greedy decoding vs. sampling (`Top-k`, `Top-p`)**\
Greedy always picks the highest logit. Sampling draws randomly from the probability distribution, optionally after `Top-k` (keep top `k` tokens) or `Top-p` (keep the smallest top set summing to at least `p`) trims the tail.

**KV cache and GQA (Grouped Query Attention)**\
Per-block GPU memory storing past rotated `K` and unrotated `V` vectors so decode steps do not recompute earlier tokens. GQA shares one KV head across groups of query heads (4:1 in Llama 3.1 8B) to reduce cache size by 75%.

**Prefill, decode, TTFT, and ITL**\
Prefill reads all prompt tokens in parallel (contributing to time to first token, TTFT). Decode emits one token per sequential pass (setting inter-token latency, ITL).

**HBM (VRAM), L2 cache, SM, SRAM, registers, and Tensor Cores**\
GPU hardware hierarchy: large main memory (HBM/VRAM) feeds shared on-chip L2 cache, which streams small rectangles called **tiles** into streaming multiprocessors (SMs) holding fast L1/shared SRAM, register files, and matrix-multiply Tensor Cores.

**FlashAttention and FLOPs**\
FlashAttention computes tiled attention in on-chip SRAM so prefill never stores an `N × N` score matrix in HBM. FLOPs measure floating-point arithmetic operations.
