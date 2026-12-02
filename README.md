# MixMatch

**A music community for discovering people, finding your sound, and connecting around creative opportunities.**

[Website](https://mixmatchmusic.vercel.app)

## About

MixMatch helps music-minded people build a music identity, discover other members, join interest-based communities, and connect around gigs and booking inquiries.

Music is shared through external links; MixMatch does not host or stream audio.

## Features

- Member profiles and Soundprints
- People discovery and personalised recommendations
- Interest-based Circles and community posts
- Weekly Mix Drop recommendations
- One-to-one messaging
- Gig listings and applications
- Booking inquiries
- Reporting, blocking, and moderation tools

## Technology

- Next.js
- NestJS
- PostgreSQL
- TypeScript
- pnpm workspaces
- Docker

## Getting Started

### Prerequisites

Ensure you have the following installed:

- Node.js (use the version specified by the repository)
- pnpm (use the version specified by the repository)
- Git
- Docker and Docker Compose

### Installation

Clone the repository:

```bash
git clone <repository-url>
cd MixMatch
```

Enable Corepack and install dependencies:

```bash
corepack enable
pnpm install
```

Start the required local services:

```bash
docker compose up -d postgres mailpit
```

Run database migrations and seed the launch data:

```bash
cd apps/api
pnpm migrate
pnpm seed:launch
```

Start the API development server:

```bash
pnpm dev
```

### Environment Configuration

Configure local environment variables for:

- PostgreSQL connection
- Application URLs
- Authentication
- Email provider settings

Local email can be captured using Mailpit.

See the email and deployment documentation before configuring a shared environment.

**Important:** Never commit `.env` files, credentials, API keys, or other secrets.

## Available Commands

| Command | Description |
|---|---|
| `pnpm lint` | Run lint checks. |
| `pnpm typecheck` | Run TypeScript checks. |
| `pnpm test` | Run API tests. |
| `pnpm e2e` | Run browser end-to-end tests. |
| `pnpm build` | Build the web application. |

For the complete and current command list, check the root and application-level `package.json` files.

## Documentation

See [`docs/03-architecture.md`](docs/03-architecture.md) and the [`docs/`](docs/) directory for:

- Project documentation
- Architecture details
- Additional development guidance

## Contributing

Contributions are welcome.

Before opening a pull request:

1. Review the project documentation and existing conventions.
2. Create a branch for your change.
3. Keep changes focused and include tests where appropriate.
4. Run the relevant lint, type-check, test, and build commands.
5. Update documentation whenever behaviour or setup instructions change.

Please open an issue to discuss significant changes before investing substantial effort.

## Security

Do not report security vulnerabilities in public issues.

Contact the project maintainers privately with a description of the issue and steps to reproduce it.

## License

See the repository's `LICENSE` file for the applicable license.

If no `LICENSE` file is present, all rights remain with the copyright holder, and reuse is not automatically permitted.
