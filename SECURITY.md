# Security

Please report vulnerabilities privately using GitHub's private vulnerability reporting.
If it is unavailable, ask the maintainer for a private channel without posting exploit
details in a public issue.

- Identity is a random httpOnly cookie. There are no accounts or passwords. Clearing
  cookies loses the identity, and a new browser window is a new player, so votes can be gamed.
- Visitor IPs are stored only as salted hashes, for rate limits and vote limits.
- Posts are public. The word filter is basic; operators moderate with the admin delete.
- Keep MongoDB private, use HTTPS, and keep `ADMIN_KEY` and `MEMEOSTAN_IP_SALT` secret.
