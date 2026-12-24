import { exportCompanies } from "@/lib/directory-export";

export const GET = (request: Request) => exportCompanies(request);
