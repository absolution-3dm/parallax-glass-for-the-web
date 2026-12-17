import { StrictMode } from "react";
import { prerender } from "react-dom/static";
import { App } from "./app";
import { renderSeoHead, seoRoutes } from "./seo";

export { seoRoutes };

export async function renderPage(pathname: string) {
  // Wait for lazy route content so the HTML contains the complete preview.
  const { prelude } = await prerender(
    <StrictMode>
      <App initialPath={pathname} />
    </StrictMode>,
  );
  return {
    appHtml: await new Response(prelude).text(),
    headHtml: renderSeoHead(pathname),
  };
}
