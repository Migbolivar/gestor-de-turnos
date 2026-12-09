# Contributing to Gestor de Turnos

Thank you for considering contributing! This project follows the [roadmap.sh](https://roadmap.sh/) pattern for open source contribution.

## Code of Conduct

Please read our [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) before participating.

## How Can You Contribute?

### Reporting Issues
- Use the [issue templates](.github/ISSUE_TEMPLATE/) to report bugs or request features
- Be clear about the environment (Docker, Netlify, Railway, local)
- Include steps to reproduce for bug reports

### Development
1. **Fork the repository** and create a branch from `main`
2. **Run the development setup:**
   ```bash
   # Install dependencies
   cd apps/api && npm install
   cd apps/web && npm install

   # Start the development environment
   docker compose up -d
   # or locally:
   npm run dev  (in each app directory)
   ```

3. **Make your changes** following the project's patterns:
   - TypeScript strict mode
   - Design tokens from `design.md`
   - Commit messages follow [conventional commits](https://www.conventionalcommits.org/)

4. **Test your changes:**
   ```bash
   # API
   cd apps/api && npm run build && npm test

   # Web
   cd apps/web && npm run build
   ```

5. **Commit and push:**
   ```bash
   git checkout -b my-feature
   # ... make changes
   git commit -m "feat: add my feature"
   git push origin my-feature
   ```

6. **Submit a Pull Request** using the template in `.github/PULL_REQUEST_TEMPLATE.md`

## Development Standards

### Conventional Commits
We use [conventional commits](https://www.conventionalcommits.org/) for clear versioning:

```
type: optional scope

description

[optional body]

[optional footer(s)]
```

Types:
- `feat`: A new feature
- `fix`: A bug fix
- `docs`: Documentation changes
- `style`: Formatting, missing semi-colons, etc.
- `refactor`: Code refactoring
- `test`: Adding missing tests
- `chore`: Build/task changes

### Code Style
- Follow the existing code patterns in `apps/api/src/` and `apps/web/src/`
- Use the design tokens from `design.md` for all styling
- Run `npm run lint` before committing (when configured)
- Maintain the existing test patterns

## Branch & PR Workflow
1. Always branch from `main`
2. Keep your branch up to date with `main` (`git rebase main`)
3. Squash commits if you have multiple minor commits
4. Ensure all checks pass in the PR

## License
By contributing, you agree that your contributions will be licensed under the [MIT License](LICENSE).