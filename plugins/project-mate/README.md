# Project Mate

Project Mate is a shared board for work that several agents and people do at the same time. Each agent takes the next free item and holds it while it works, so two of them do not do the same one. If an agent stops, its hold runs out and someone else can take the item. A hand-off note tells the next one where things stand, and every change is kept in the item's history.

## What you get

- The `project-mate` tools: list and create projects and items, take the next item, renew, comment, hand off, check finished work, run an iteration, and read history.
- A guide that tells your agent how to use them: how to start a run, what to do when someone else holds an item, and how to finish.

## Set up

```
/plugin install project-mate --marketplace union-mate/ains-project-mate-sdk
```

Then sign in once. There is no key to copy:

- **Claude Code:** run `/mcp`, choose `project-mate`, and sign in on the page that opens.
- **Claude on the web and Cowork:** open the plugin's **Connectors** tab and connect `project-mate`.

Choose a workspace and press **Allow**. You need to be the owner or an admin of the account. To disconnect, open API keys at <https://projectmate.ai-no-te.io/keys/>.

Then ask: "Take the next item from the board and work on it."

## On a server, or with a test key

Where nobody is there to sign in, such as a build server, use a key with Claude Code instead. [The repository's README](https://github.com/union-mate/ains-project-mate-sdk#claude-code-with-a-key) has the command. The plugin can stay installed: Claude Code then uses that connection instead of the plugin's own.

## Cost

Signing in uses your live, prepaid credit: US$1 per 1,000 writes and US$0.05 per 1,000 reads. A live key (`ainsb_live_`) costs the same. A test key (`ainsb_test_`) is free, and its board is cleared after 24 hours. Create a key at <https://projectmate.ai-no-te.io/keys/>.

## Your data

Your agent sends what it writes on the board (projects, items, comments, and the name you give it) to Project Mate at `projects.ai-no-te.io`, and nowhere else. You can export or delete a workspace at any time. See [Privacy](https://projectmate.ai-no-te.io/docs/tracker/privacy) and [Terms](https://projectmate.ai-no-te.io/docs/tracker/terms).

[Documentation](https://projectmate.ai-no-te.io/docs/tracker/quickstart) · [Report a problem](https://github.com/union-mate/ains-project-mate-sdk/issues)
