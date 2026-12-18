import { useEffect } from "react";
import { useLocation } from "react-router-dom";

export default function ScrollToTop() {
  // This hook grabs the current URL path (like "/products" or "/cart")
  const { pathname } = useLocation();

  // Every time the pathname changes, this runs and scrolls to the top
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  // This component doesn't show anything on the screen, it just works in the background
  return null;
}