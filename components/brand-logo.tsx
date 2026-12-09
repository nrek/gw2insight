import Image from "next/image";
import logo from "../.assets/logo.svg";

export function BrandLogo({ className }: { className?: string }) {
  return <Image src={logo} alt="GW2 Insight" priority unoptimized className={className} />;
}
