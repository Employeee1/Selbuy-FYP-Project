import PageMeta from "../../components/common/PageMeta";
import AuthLayout from "./AuthPageLayout";
import SignUpForm from "../../components/auth/SignUpForm";

export default function SignUp() {
  return (
    <>
      <PageMeta
        title="Create Account | Selbuy"
        description="Join the Selbuy marketplace as a buyer or seller"
      />
      <AuthLayout>
        <SignUpForm />
      </AuthLayout>
    </>
  );
}
