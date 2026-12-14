import { redirect } from "next/navigation";

// Sectors now live on /stocks ("Stocks and Sectors").
export default function SectorsPage() {
  redirect("/stocks#sectors");
}
