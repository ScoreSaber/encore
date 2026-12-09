import "../docs.css";

import { use } from "react";

import { useFumadocsLoader } from "fumadocs-core/source/client";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from "fumadocs-ui/layouts/docs/page";
import mdxComponents from "fumadocs-ui/mdx";

import type { Route } from "./+types/docs";

import { docs } from "@/lib/docs-content";
import { docsLayoutOptions } from "@/lib/docs-layout";
import { docsSource } from "@/lib/docs-source.server";

export async function loader({ params }: Route.LoaderArgs) {
  const page = docsSource.getPage(params["*"].split("/").filter(Boolean));
  if (!page) throw new Response("Not found", { status: 404 });

  return {
    path: page.path,
    pageTree: await docsSource.serializePageTree(docsSource.pageTree),
  };
}

export default function Docs({ loaderData }: Route.ComponentProps) {
  const { pageTree, path } = useFumadocsLoader(loaderData);
  const page = docs.getPage(path);
  if (!page) throw new Response("Not found", { status: 404 });
  const { body: MDX, toc } = use(page.load());
  const { description, full, title } = page;

  return (
    <DocsLayout tree={pageTree} {...docsLayoutOptions()} themeSwitch={{ enabled: false }}>
      <DocsPage toc={toc} full={full}>
        <title>{`${title} | Encore Docs`}</title>
        {description ? <meta name="description" content={description} /> : null}
        <DocsTitle>{title}</DocsTitle>
        {description ? <DocsDescription>{description}</DocsDescription> : null}
        <DocsBody>
          <MDX components={mdxComponents} />
        </DocsBody>
      </DocsPage>
    </DocsLayout>
  );
}
