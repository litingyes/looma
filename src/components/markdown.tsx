import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";

const components: Components = {
  table({ children }) {
    return (
      <div className="typeset-scroll">
        <table>{children}</table>
      </div>
    );
  },
};

export function Markdown({ children }: { children: string }) {
  return (
    <div className="typeset typeset-docs max-w-[42em]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={components}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
