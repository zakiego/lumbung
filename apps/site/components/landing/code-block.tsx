import { codeToHtml, createCssVariablesTheme } from "shiki"

// Token colors come from CSS variables (--syntax-* in app/landing.css), so one
// render serves both themes and the colors stay with the landing's tokens.
const theme = createCssVariablesTheme({ name: "css-variables", variablePrefix: "--syntax-", fontStyle: true })

// Highlighted at build time in a server component: the page ships the
// markup and no highlighter. CodeFrame wraps it with the copy button.
export async function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const html = await codeToHtml(code, { lang, theme })
  return <div className="contents" dangerouslySetInnerHTML={{ __html: html }} />
}
