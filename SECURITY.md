# Security policy

Harbor lets local AI agents control your browser, so security reports matter.

Please report vulnerabilities privately through [GitHub security advisories](https://github.com/azvyae/harbor/security/advisories/new), not in public issues. Include steps to reproduce, and the browser, OS and harness versions.

In scope, for example:

- An agent or a web page reaching tabs outside the "Agent" tab group.
- An agent reaching a site the user did not allow, or rejected.
- An agent reading or acting on a blocked site.
- A way to make the extension run agent-supplied code while "Let agents run scripts" is off, or on a site the user didn't allow.
- A forged answer to the permission question, for example from a web page.
- Another local user or a website reaching the native host socket.
- Browser tools running while "Let agents use this browser" is off.
- An agent pinned with `HARBOR_PROFILE` reaching another browser profile.
- Text from a web page reaching a shell.
