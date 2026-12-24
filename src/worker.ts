import { handleApi } from "./server/rooms";

export { Rooms } from "./server/rooms";

export default {
  async fetch(request: Request, env: any): Promise<Response> {
    return (await handleApi(request, env)) ?? env.ASSETS.fetch(request);
  },
};
