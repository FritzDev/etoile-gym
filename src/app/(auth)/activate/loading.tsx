import { AuthLoading } from "../auth-loading";

// Activation: one field, the link's expiry hint, and the phone's title block.
export default function ActivateLoading() {
  return <AuthLoading fields={1} mobileText hint />;
}
