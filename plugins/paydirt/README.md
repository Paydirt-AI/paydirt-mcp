# Paydirt for Claude Code

Paydirt adds voice and text feedback forms to iOS subscription apps: a
question when someone cancels a subscription or a trial, and a Suggest a
Feature form. This plugin lets Claude install Paydirt in your app and read the
answers people give.

## What is in the plugin

- A skill, `install-paydirt`, that tells Claude how to add Paydirt to an iOS
  project.
- A connection to Paydirt's hosted server at `https://mcp.paydirt.ai/mcp`.

The plugin runs no code on your computer and installs no packages. Claude
edits your project itself, with its own tools, after you confirm the plan.

## How to use it

Add the marketplace and install the plugin:

```text
/plugin marketplace add Paydirt-AI/paydirt-mcp
/plugin install paydirt@paydirt-plugins
/reload-plugins
```

The first time Claude uses Paydirt, your browser opens so you can sign in to
Paydirt and allow access. An account is created if you do not have one.

Then say "Add Paydirt to this app." Claude inspects the project and proposes
the forms and where their answers go, in one message. After you confirm, it
creates the forms, adds the SDK, writes the SDK key into the project, and
builds and launches the app with a test form open. Existing feedback screens
and purchase flows are kept, and you never paste a key.

Later you can ask "What are people saying when they cancel?" and Claude reads
the answers from Paydirt.

## What data it sends

Claude sends Paydirt's server only what the setup needs: the app's name,
bundle ID and description, the subscription provider and product IDs it finds
in the project, the path of the file that holds your cancel flow, where each
form goes, and the Slack channels you choose. The contents of your source
files are not sent. Paydirt returns the forms, the SDK key, and the feedback your app's
users submitted.

Privacy policy: https://www.paydirt.ai/privacy
Help: https://www.paydirt.ai/contact

## Icon credit

The gold in the icon is cut from a photo of a gold nugget from Brazil in the
Royal Treasure Museum, Lisbon, by
[Jules Verne Times Two](https://commons.wikimedia.org/wiki/File:Gold_nugget_from_Brazil,_Royal_Treasure_Museum,_Lisbon,_Portugal_julesvernex2.jpg),
licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). It
was cropped, brightened and cut to the shape of the Paydirt eye; the icon is
shared under the same licence.
