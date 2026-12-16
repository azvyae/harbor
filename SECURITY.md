# Security policy

Harbor lets local AI agents control your browser, so security reports matter.

Please report vulnerabilities privately through [GitHub security advisories](https://github.com/azvyae/harbor/security/advisories/new), not in public issues. Include steps to reproduce, and the browser, OS and harness versions.

In scope, for example:

- An agent or a web page reaching tabs outside the "Agent" tab group.
- Another local user or a website reaching the native host socket or the harness token.
- An agent reading or acting on a blocked site.
- Browser tools running while browser control is turned off.
- An agent pinned with `HARBOR_PROFILE` reaching another Chrome profile.
- Text from a web page reaching a shell.
