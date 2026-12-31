# How language models generate text

Follow a single prompt from the first token to the final response.

## The next token

Imagine typing “The capital of France is” and watching the word “Paris” appear. What happened in that brief pause?

A language model can produce an entire paragraph by answering one small question over and over. Given the text so far, which piece of text should come next? Each piece is called a **token**. It could be a whole word, part of one, or a punctuation mark.

![One prediction step. The chosen token becomes part of the next input.](prediction.svg)

We’ll follow the same five words through a typical decoder-only transformer. For this example, we’ll give the model an unfinished sentence to complete. A chat application also includes instructions and special tokens that mark where different messages begin and end.

## Tokenization

The first step is to turn the string into a sequence of integers. A tokenizer breaks text into pieces from a fixed vocabulary and looks up the ID for each piece. Here’s one possible split, with a leading space inside each token after the first.

```text
"The"  " capital"  " of"  " France"  " is"
```

Try putting a period at the end, or typing the sentence entirely in capitals. Even a small edit can change the split. Different models also use different vocabularies, so the same sentence can take up a different amount of space in each model.

A token ID works like a page number in a dictionary. Two IDs can sit right next to each other and refer to completely unrelated things. To find useful relationships between tokens, we need the next step.

## Embeddings

Imagine a table with one row for each token in the vocabulary. Each row contains a long list of numbers called an **embedding**. The model learned those numbers during training.

![Each token ID selects one row of the embedding table.](tokens.mmd)

For our five tokens, the model looks up five rows. If the embedding width were 768, the result would be a grid with five rows and 768 columns. Each row is now a vector the model can transform using arithmetic.

Word order matters, too. “Paris is in France” and “France is in Paris” use similar words, but the relationship runs in opposite directions. Transformers use information about position to distinguish sequences like these. Exactly how they incorporate position depends on the model.

## Attention

Consider two different sentences.

> The capital of France is ...

> The capital of Japan is ...

In both cases, the final token is the same. A prediction based on that token alone would have no way to choose between Paris and Tokyo. **Attention** gives the representation at the last position a way to incorporate information from earlier positions.

Each attention head creates three vectors for each position. A *query* describes what that position is looking for. A *key* helps determine how relevant another position is. A *value* carries information that can be passed along.

1. Compare the query at the last position with the available keys.
2. Convert the scores into weights that sum to one.
3. Combine the values using those weights.

In a causal language model, a position can attend to itself and earlier positions. During training, this restriction prevents it from peeking ahead at the answer.

## Transformer layers

Attention is one part of a larger block. A feed-forward network also transforms the representation at each position. Residual connections carry earlier information forward as the block adds its changes.

The output of one block becomes the input to the next. By the last layer, the vector at “ is” carries information about the whole phrase. Changing France to Japan can now change the prediction, even though the lookup for “ is” started from the same embedding.

## Choosing a token

The model converts the last vector into a list of scores called **logits**, one per vocabulary entry. A function called softmax turns these scores into a probability distribution.

Suppose the model assigns the following probabilities. These numbers are illustrative.

| Possible continuation | Probability |
|:----------------------|------------:|
| ` Paris`              | 91%         |
| ` the`                | 5%          |
| ` located`            | 2%          |
| All other tokens      | 2%          |

A greedy decoder picks the highest score. A sampling decoder draws a token from a distribution, so a less likely continuation can still win. Temperature adjusts how concentrated the distribution is before sampling.

<details>
<summary>Can two different choices lead to the same answer?</summary>

Yes. One sequence starts with “ Paris”. Another starts with “ the” and continues with “ city of Paris”. Both name the same city. The probabilities above describe just the <u>next token</u>.

</details>

## Generating the response

Suppose the decoder picks “ Paris”. That token now belongs to the input. On the next step, the model predicts what follows “The capital of France is Paris”. A period would be a reasonable choice.

![Each choice extends the input for the next prediction.](decoding.excalidraw)

In this simplified Python loop, `model(tokens)` returns one set of scores per position. We take the last set with `[-1]` and pass it to `choose`. The loop stops when the model picks the end token or we reach 100 steps.

```python
tokens = encode(prompt)
for _ in range(100):
    scores = model(tokens)[-1]
    token = choose(scores)
    if token == END:
        break
    tokens.append(token)
```

The short version hides an important optimization. Many implementations save the keys and values from previous positions in a **KV cache**. That lets the model reuse work it already did when processing the prompt.

This also helps explain two different waits you can feel in a chat app. Before the first word appears, the model has to process the prompt. After that, each new token depends on the one just selected. A long input and a long output can slow down different parts of the interaction.

## Try it yourself

Write down three plausible continuations for “I walked into the bank and”. Then add “to deposit a check” or “to watch the river” earlier in the paragraph. Notice which predictions suddenly seem unlikely.

You just changed the context while keeping the final words fixed. That’s the same distinction we saw with France and Japan, and it’s a useful starting point for thinking about why a carefully chosen example can change a model’s answer.

For a visual walkthrough, see [The Illustrated GPT-2](https://jalammar.github.io/illustrated-gpt2/). To compare decoding strategies in code, see the [Hugging Face text generation guide](https://huggingface.co/docs/transformers/llm_tutorial).
