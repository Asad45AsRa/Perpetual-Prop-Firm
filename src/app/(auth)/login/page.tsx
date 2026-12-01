import { AuthFlow } from "@/components/auth/AuthFlow";

// Same passwordless flow as /signup: it signs an existing trader in and creates the account on first use.
export default function LoginPage() {
  return <AuthFlow />;
}