import { ReloadOnRestore } from "@/components/reload-on-restore";

// The auth screens draw their own cover and form sheet: they share the layout
// but not one card, because a phone stacks them and a computer puts them side
// by side (docs/design/redesign/, shared screens).
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <ReloadOnRestore />
      {children}
    </>
  );
}
