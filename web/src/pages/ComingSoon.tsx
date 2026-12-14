import { Link } from "react-router-dom";
import { buttonClasses } from "../components/ui";

export default function ComingSoon({ title, stage }: { title: string; stage?: string }) {
  return (
    <div className="max-w-[54ch] space-y-4 py-12">
      <h1 className="font-display text-2xl font-semibold text-fg">{title}</h1>
      <p className="text-sm text-fg-soft">
        {stage ? `Scheduled for ${stage}.` : "Route not found."}
      </p>
      <Link to="/" className={buttonClasses("secondary")}>
        Back to Command
      </Link>
    </div>
  );
}
