import { redirect } from "next/navigation";

// The forecasts section was retired; old links land on the overview.
export default function ForecastsPage() {
  redirect("/");
}
