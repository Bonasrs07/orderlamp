# Security notes

- **No accounts and no personal data.** A visitor picks a role and gets a private copy of the restaurant. A job deletes copies older than two days, once a day.
- **Session.** The cookie holds the copy and the role, signed with HMAC, HttpOnly, SameSite=Lax and Secure online. Changing the role by hand breaks the signature.
- **Isolation.** Every request reads and writes only inside the visitor's copy, and the foreign keys include it, so an item cannot point to somebody else's order.
- **Input.** Every body goes through a schema before any rule sees it. SQL always uses parameters.
- **AI.** The question is treated as text from a stranger. The model has no tools and cannot change anything. Its reply counts only in the agreed format and when it cites a source that was sent. The screen shows it as plain text.
- **AI and money.** Sales, costs and stock are added to a question only when the session is the manager's. For any other role they never leave the API, so there is nothing to trick out of the model. A test checks it.
- **Cost.** 60 changes per minute for each address, and 150 live answers per day for everybody. After that the assistant shows the closest section of the manual, the menu or the reports.
- **Logs.** Route, status and time. Never the question, the notes or the address.

**Known limits.** Choosing a role is not a sign-in: this is a demo, and a real product needs accounts. The limit per address is per Cloudflare location, so it slows abuse down and does not stop a determined person.
