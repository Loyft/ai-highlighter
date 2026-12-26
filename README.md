# AI-text highlighter

> *"If it's not worth being written by a human, it's not worth being read by a human."*

A userscript for Firefox and LibreWolf that highlights writing habits common in AI-generated text, gives each page a score and keeps a "Hall of Slop" of the highest scorers. It works on English and German text.

It counts patterns. It doesn't differentiate who wrote something, so it works unbiased.

![A demo article with highlighted sentences and the hover popup](screenshots/highlights.png)

## Spot AI Posts

The highlighter makes it easy to spot AI-generated posts and texts. Telltale sentences light up in color as you browse, so you can see at a glance which posts deserve a second look (or none at all). In the example below, one of the four stands out right away.

![Four forum posts, one of them with highlights](screenshots/forum.png)

## Features

- Color-coded highlights for 15 kinds of signs, with an explanation on hover
- A score for every page and a list of all matches with a verdict
- A Hall of Slop for the five highest-scoring websites
- A switch for every sign
- No network requests

## Install

Requires Firefox or LibreWolf 140 or newer.

1. Install the [Violentmonkey](https://addons.mozilla.org/firefox/addon/violentmonkey/) add-on.
2. Open [`ai-text-highlighter.user.js`](ai-text-highlighter.user.js) in this repository and click **Raw**.
3. Confirm the installation in the Violentmonkey tab that opens.
4. Reload any open pages.

If no installation tab opens, create a new script in the Violentmonkey dashboard, replace the template with the contents of the file and save.

To update, repeat these steps.

## Using it

- **Hover** a highlight to see why it was marked.
- **Click the pill** in the bottom right to list every match. Click an entry to jump to it.
- **Click the crown** to open the Hall of Slop.
- **Change settings** from the Violentmonkey toolbar icon: choose **Settings**. Each sign can be switched off separately, which also removes it from the score.

The pill reads `signs found | score`. It is green at 0, yellow from 1 to 5 and red above 5.

## What it looks for

| Strength | Points | Signs |
|---|---|---|
| Strong | 3 | Em-dashes, spaced en-dashes, "not X but Y", chatbot leftovers, stock openers, copy-paste traces, self-answered questions, emoji bullets, bold-label bullet points |
| Medium | 2 | Three items in a sentence, three very short sentences in a row, bulleted lists with three entries, trailing -ing endings |
| Low | 1 | Pet words, filler phrases |

Sentences with a dash also get a warning sign at each end. Pet words are marked more strongly inside their sentence. Highlights are stronger on dark pages.

## Verdicts

The match list ends with a verdict based on the score.

| Score | Verdict |
|---|---|
| 0 to 3 | Likely human made |
| 4 to 5 | Likely AI assisted |
| 6 to 15 | A bit of AI help |
| 16 to 30 | Thank you, Claude |
| 31 and up | AI Slop = ✅ |

Em-dashes and spaced en-dashes are the exception: a page with either one gets at least "A bit of AI help", even with a low score.

![The list of matches with the verdict](screenshots/match-list.png)

## Hall of Slop

The five highest-scoring websites, one entry each. High scores earn a title:

| Score | Title |
|---|---|
| Above 50 | Slop Overload |
| Above 75 | Professional Slop |
| Above 100 | Slop Master 3000 |

![The Hall of Slop with five example websites](screenshots/hall-of-slop.png)

## Settings

![The settings panel](screenshots/settings.png)

## Privacy

Everything runs in your browser and no text is sent anywhere.

To build the Hall of Slop, the script stores the address, title and score of the top five pages in Violentmonkey's storage. It removes parameters that look like login data from addresses. This includes private windows if you allow Violentmonkey to run in them. To turn it off, untick **Remember high scores**. To delete what is stored, use **Reset the records** in the Hall of Slop.


## License

[MIT](LICENSE)
