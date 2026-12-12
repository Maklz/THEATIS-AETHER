# Security remediation checklist

This repository previously contained runtime SQLite database files and local configuration material in the supplied project archive. Treat any credentials that were ever committed or shared outside a trusted secret store as exposed.

## Required operator actions

- [ ] Rotate API keys and bot tokens that appeared in any shared `.env` or backup file.
- [ ] Change passwords for any accounts whose credentials appeared in test fixtures or shared files.
- [ ] Review provider logs and account activity for unexpected use.
- [ ] Remove runtime databases from the default branch and purge them from Git history using a reviewed history-rewrite procedure.
- [ ] Coordinate the history rewrite with all contributors; everyone must re-clone or carefully reset local branches.
- [ ] Review the database contents and determine whether personal or payment-related data was exposed. Follow applicable notification and legal obligations.
- [ ] Keep production secrets in deployment secrets, never in Git.
- [ ] Back up production databases before deploying code that changes database paths or schemas.

## Important distinction

Deleting a file in a new commit does not erase it from earlier Git commits, forks, caches, or existing clones. A history rewrite is a separate, destructive repository operation and must be planned and verified before force-pushing.

## Runtime database policy

SQLite files are runtime state. They must be persisted in a protected volume or managed database, backed up, access-controlled, and excluded from source control.
