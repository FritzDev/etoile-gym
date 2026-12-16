import { AuthLoading } from "./auth-loading";

// Sign-in: two fields, no hint below the button.
export default function SignInLoading() {
  return <AuthLoading fields={2} />;
}
