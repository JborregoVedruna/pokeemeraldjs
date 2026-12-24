import { extract } from './extract';

extract(process.argv.slice(2), (message) => void process.stdout.write(`${message}
`)).then(
  (code) => process.exit(code),
  (error: unknown) => {
    process.stderr.write(`${error instanceof Error ? (error.stack ?? error.message) : String(error)}
`);
    process.exit(1);
  },
);
