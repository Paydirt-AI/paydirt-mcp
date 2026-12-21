# Paydirt for Claude Code

Paydirt adds voice and text feedback forms to iOS subscription apps: a
question when someone cancels a subscription or a trial, and a Suggest a
Feature form. This plugin lets Claude install Paydirt in your app and read the
answers people give.

## What is in the plugin

- A skill, `install-paydirt`, that tells Claude how to add Paydirt to an iOS
  project. Every step and every line of Swift it uses is written in the skill
  and its `reference` folder, where you can read it.
- A connection to Paydirt's hosted server at `https://mcp.paydirt.ai/mcp`.

The plugin has no scripts or hooks and runs no code of its own. Claude edits
your project itself, with its own tools, after you confirm the plan. Paydirt's
server supplies only values, such as the app's public key and form IDs. It
does not tell Claude what to do.

## How to use it

The first time Claude uses Paydirt, your browser opens so you can sign in to
Paydirt and allow access. An account is created if you do not have one.

Then say "Add Paydirt to this app." Claude inspects the project and proposes
the forms and where their answers go, in one message. After you confirm, it
creates the forms, adds the SDK, writes the SDK key into the project, and
builds and launches the app with a test form open. Existing feedback screens
and purchase flows are kept, and you never paste a key.

Later you can ask "What are people saying when they cancel?" and Claude reads
the answers from Paydirt.

## What it changes in your project

After you confirm the plan, Claude makes these changes inside the iOS project
and nowhere else:

- Adds the Paydirt Swift package from
  `https://github.com/Paydirt-AI/paydirt-ios` (version 2.3.4 or newer) to the
  app target.
- Writes the app's public Paydirt key into the app's startup code. This key
  is meant to ship inside the app. No secret key is used.
- Adds a microphone usage message, if the app has none, so people can answer
  by voice.
- Connects cancellation feedback to the subscription code the app already
  has. For a RevenueCat app this copies one Swift file from the plugin into
  the app.
- Adds a Suggest a Feature entry where you chose.
- Adds a test trigger that exists only in Debug builds and opens a form on
  first launch.
- Builds the app and launches it in the simulator, or on a connected iPhone.

It does not change settings outside the project, does not create scheduled
tasks, and leaves your existing feedback screens and purchase flows as they
are.

## AI models that write text

Some of what Paydirt shows you is written by an AI model that another company
runs. Paydirt's server sends them the feedback text to do it.

- **Follow-up questions in the form** are written by an OpenAI model, from what
  the person just answered.
- **Voice answers** are turned into text by an OpenAI speech-to-text model.
- **Summaries and analysis** (the summary under each response, and the answers
  from `paydirt_get_summary` and `paydirt_ask`) are written by Anthropic's
  Claude. If Claude is unavailable, an OpenAI model writes them.

The person's own questions and answers are always returned word for word next
to any summary, and they are the source of truth.

## What data it sends

Claude sends Paydirt's server only what the setup needs: the app's name,
bundle ID and description, the subscription provider and product IDs it finds
in the project, the path of the file that holds your cancel flow, where each
form goes, and the Slack channels you choose. The contents of your source
files are not sent. Paydirt returns the forms, the SDK key, and the feedback your app's
users submitted.

Once the SDK is in your app, the app sends Paydirt's API at `api.paydirt.ai`,
and nowhere else, what a person submits in a form: their typed or spoken
answer, the app's user ID if it has one (or RevenueCat's app user ID when
RevenueCat is set up), and their current App Store subscription: product,
price, billing period, free trial or paying, the day of the trial, and whether
renewal is on. The subscription details can be turned off with one line of
Swift, which the skill adds if you ask.

## For a reviewer

- **Package it adds:** one Swift package, Paydirt's own open-source iOS SDK at
  `https://github.com/Paydirt-AI/paydirt-ios` (MIT license, no dependencies).
- **Servers it talks to:** `mcp.paydirt.ai` from Claude, during setup and when
  you read feedback. `api.paydirt.ai` from your app, when a person answers a
  form. Both are Paydirt's. Nothing goes to any other host.
- **Key it writes:** the public Paydirt key for your app. Paydirt issues it,
  it works only from your app's bundle ID, and it is sent only to
  `api.paydirt.ai`. The plugin never reads or sends any other key.
- **Instructions:** every step is in the skill's own files. Replies from
  Paydirt's server are used for values only.
- **Other plugins and tools:** it installs none, and it asks you to install
  none.
- **Lasting changes:** only the edits to your iOS project listed above, which
  you can review and revert in git. Nothing is scheduled, nothing runs in the
  background, and nothing outside the project folder is touched.

Privacy policy: https://www.paydirt.ai/privacy
Help: https://www.paydirt.ai/contact

## Icon credit

The gold in the icon is cut from a photo of a gold nugget from Brazil in the
Royal Treasure Museum, Lisbon, by
[Jules Verne Times Two](https://commons.wikimedia.org/wiki/File:Gold_nugget_from_Brazil,_Royal_Treasure_Museum,_Lisbon,_Portugal_julesvernex2.jpg),
licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). It
was cropped, brightened and cut to the shape of the Paydirt eye; the icon is
shared under the same licence.
