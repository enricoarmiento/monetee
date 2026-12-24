// Il minimo indispensabile, per non mescolare i tipi globali di Workers con quelli del browser.
declare module "cloudflare:workers" {
  export class DurableObject {
    protected ctx: any;
    protected env: any;
    constructor(ctx: any, env: any);
  }
}
declare class WebSocketPair {
  0: any;
  1: any;
}
declare class WebSocketRequestResponsePair {
  constructor(request: string, response: string);
}
