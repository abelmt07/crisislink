import { Link } from "react-router-dom";
import { buttonClasses } from "../components/ui";

export default function ComingSoon({ title, stage }: { title: string; stage?: string }) {
  return (
    <div className="max-w-[60ch] space-y-4">
      <h1 className="font-display text-3xl leading-tight font-semibold">{title}</h1>
      <p className="text-fg-soft">
        {stage ? `This page is built in ${stage}.` : "There is nothing at this address."}
      </p>
      <Link to="/" className={buttonClasses("secondary")}>
        Back to Command
      </Link>
    </div>
  );
}
