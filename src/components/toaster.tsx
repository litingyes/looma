import { Toaster as Sonner } from "sonner";

export function Toaster() {
  return (
    <Sonner
      position="bottom-right"
      theme="light"
      richColors
      closeButton
      toastOptions={{ className: "font-sans" }}
    />
  );
}
