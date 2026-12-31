declare module 'cloudflare:node' {
  export function httpServerHandler(options: { port: number }): {
    fetch(request: import('@cloudflare/workers-types').Request, env: unknown, context: import('@cloudflare/workers-types').ExecutionContext): Promise<Response>;
  };
}
declare module 'cloudflare:workers' {
  export const env: Record<string, unknown>;
}
declare module '*.md' {
  const text: string;
  export default text;
}
