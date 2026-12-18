import { loader } from "fumadocs-core/source";

import { docs } from "@/lib/docs-content";

export const docsSource = loader({
  baseUrl: "/docs",
  source: docs.toFumadocsSource(),
});
