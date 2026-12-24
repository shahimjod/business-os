import { exportPeople } from "@/lib/directory-export";

export const GET = (request: Request) => exportPeople(request);
