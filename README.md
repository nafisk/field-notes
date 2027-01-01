# [Field Notes](https://nafisk.github.io/field-notes/)

I write illustrated guides that follow one small example through a whole system.

Start with [**How an LLM Generates a Reply**](https://nafisk.github.io/field-notes/language-models/). A tiny language model reads `Hello world` and replies `!!`. It takes three passes to produce those two characters. The first two each predict an exclamation mark. The third selects `STOP`, ending the reply without printing another character.

[![The guide shows the three model passes, the tokens saved in the KV cache and the section links on the right.](docs/llm-guide.png)](docs/llm-guide.png)

## 📖 Follow the example

- [Trace the prompt](https://nafisk.github.io/field-notes/language-models/#prefill-begins-text-tokens-and-embeddings) from text to three token IDs, then look up the vector for each ID.
- [Check the first prediction](https://nafisk.github.io/field-notes/language-models/#choosing-the-first-token-logits-softmax-and-sampling). Expand **All six probabilities by temperature and top-p** to see why lowering the temperature raises the probability of `!` from 60.5% to 86.1%.
- [Inspect the KV cache](https://nafisk.github.io/field-notes/language-models/#what-the-kv-cache-remembers) to see what the model can reuse when it predicts the second `!`.

Need a definition? Open the [appendix](https://nafisk.github.io/field-notes/language-models/#appendix) and expand **Glossary of terms**. Each entry links back to the section that uses it.

## ✍️ Write a guide

Each guide lives in its own folder with an `index.md` file and its diagrams. For example, `guides/02-how-dns-works/index.md` becomes `/field-notes/how-dns-works/`. The number sets the order on the homepage.

[Add a guide](docs/authoring.md#add-a-guide) · [Build and verify the site](docs/authoring.md#build-and-verify) · [Read the LLM guide source](guides/01-language-models/index.md)
