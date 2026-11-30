# Security policy

Sonara Desktop follows the [Sonara security policy](https://github.com/Open-Sonara/Sonara/blob/main/SECURITY.md): report vulnerabilities privately through GitHub's **Report a vulnerability** button on this repository's Security tab, not in a public issue.

Only the latest release gets security fixes. Installed copies update themselves, so keeping automatic updates working is part of keeping people safe.

Especially interesting for this app: ways for a web page (a server, a sign-in page, a module's frame) to reach the desktop bridge or the picker's IPC, get permissions it shouldn't, run code outside the sandbox, or make the app connect to a server without the person's say-so.
