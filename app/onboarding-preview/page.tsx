import { notFound } from "next/navigation";
import Preview from "./preview";

export default function Page() {
  if (process.env.NODE_ENV !== "development" || process.env.GW2_ONBOARDING_PREVIEW !== "1")
    notFound();
  return <Preview />;
}
