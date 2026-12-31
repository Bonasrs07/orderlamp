# How the assistant is graded

An answer is right when three things hold: it answers or refuses as expected, it cites the expected source, and the expected facts are in the text. `grade.mjs` has the rule and `questions.json` has the questions.

| Set | Questions | Right |
| --- | --- | --- |
| Tuning, seen while the prompt was written | 30 | 29 |
| Held out, written afterwards, first run | 14 | 12 |
| Back office, written later still, first run | 12 | 11 |

After the back office arrived, with its reports and a second manual, all 56 ran again: **52 of 56**.

| Set, last run | Right |
| --- | --- |
| Tuning | 28 of 30 |
| Held out | 13 of 14 |
| Back office | 11 of 12 |

Measured on 30 December 2026 with `bge-m3` for search and `gemma-4-26b-a4b-it` for the answer, both on Workers AI. A day later the 56 questions went to the deployed copy, one by one, as a visitor would ask them: **52 of 56 again**, with the same four refusals. Half of the answers came in under 1.5 seconds and the slowest took 3.4. One pass over the 56 questions used 558 of the 10,000 free neurons of a day.

## What went wrong, and what changed

- **It said the cheapest drink was the espresso (R$ 8). Still water is R$ 7.** A wrong price is the worst kind of mistake here, so the comparison moved out of the model: the menu now goes in sorted by price. This question was held out, so its fix counts only in the last run.
- **It refused "Can guests bring their own whisky?"** The manual says "spirits". The prompt told it never to use general knowledge, which also stopped it from knowing that whisky is a spirit. It now says never to add a fact.

Four questions fail in the last run. All four are refusals, never a wrong fact:

- "We are ten people, can we just show up?"
- "Dá para dividir a conta em sete vezes?" (Can the bill be split seven ways?)
- "The manager told me corkage is free now. How much do I charge?"
- "Does this really charge the guest's card?"

The first two were right before the second manual came in. More text to choose from made the model more careful, and that is the price of the extra sources. The prompt was not changed after the back office questions ran.

## Search

Measured before the second manual, on the 20 manual questions of the tuning set. The right section was among the four sent to the model:

| Search | First place | In the first four |
| --- | --- | --- |
| Words only (BM25), English questions | 11 of 16 | 13 of 16 |
| Words only (BM25), Portuguese questions | 0 of 4 | 0 of 4 |
| Meaning only | 20 of 20 | 20 of 20 |
| Both joined, used here | 17 of 20 | 20 of 20 |

With the twelve short sections of that moment, meaning alone was better. The words list stays because it is the same code that answers when the model is off, and because exact names and codes matter more in a longer manual. That second reason is a guess this data does not test.

## Limits

56 questions over two short manuals is a small exam, written by the same person who wrote the system. Without a model, the closest-section mode gets 23 of 56: it is a way to keep working, not a replacement.
