import { Link } from "react-router";
import { useTitle } from "../../hooks/useTitle";

export function NotFoundPage() {
  useTitle("Page not found");
  return (
    <section className="compose">
      <h1>This page doesn't exist.</h1>
      <p className="sub"><Link to="/matchups">Go to matchups</Link></p>
    </section>
  );
}
