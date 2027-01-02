import { exportDeals } from "./deals-export";

export const GET = (request: Request) => exportDeals(request);
