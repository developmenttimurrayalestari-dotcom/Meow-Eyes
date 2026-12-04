import React, { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { apiError } from "../lib/api";
import { toast } from "sonner";
import FacebookAuthButton from "../components/FacebookAuthButton";
import GoogleAuthButton from "../components/GoogleAuthButton";
import { authDestination, navigateAfterAuthentication, rememberAuthReturn, requestedAuthReturn } from "../lib/authReturn";

const LoginPage = () => {

  const { login, phoneEnabled } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = requestedAuthReturn(location);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const user = await login(email, password);
      toast.success(`Selamat datang, ${user.name}!`);
      rememberAuthReturn("");
      navigateAfterAuthentication(authDestination(returnTo, user.has_pin, user), navigate);
    } catch (err) {
      toast.error(apiError(err, "Gagal masuk"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-meow-bg flex items-center justify-center p-6" data-testid="login-page">
      <div className="max-w-md w-full bg-white rounded-[32px] shadow-meow-soft p-8 md:p-10">
        <div className="flex justify-center mb-6">
          <img src="/logo-meow.jpg" alt={"Meow Eyes"} className="h-20 w-20 rounded-full ring-4 ring-meow-amber/30 object-cover" />
        </div>
        <h1 className="font-heading text-3xl font-black text-center">{"Masuk ke Meow Eyes"}</h1>
        <p className="text-center text-meow-gray mt-2 text-sm">{"Lanjutkan petualangan belanja kacamatamu."}</p>

        {location.state?.passwordReset&&<p role="status" className="text-green-800 mt-4">Password berhasil diperbarui. Silakan masuk kembali.</p>}
        <form onSubmit={handleSubmit} className="mt-8 space-y-4" data-testid="login-form">
          <div>
            <label htmlFor="login-identifier" className="text-xs font-bold uppercase tracking-wider text-meow-gray">{phoneEnabled ? "Email atau nomor telepon" : "Email"}</label>
            <input
              id="login-identifier" data-testid="login-email"
              type={phoneEnabled ? "text" : "email"} autoComplete="username" required
              value={email} onChange={(e) => setEmail(e.target.value)}
              className="w-full mt-1 px-4 py-3 rounded-2xl border-2 border-transparent bg-meow-bg focus:bg-white focus:border-meow-salmon outline-none transition"
              placeholder={phoneEnabled ? "Email atau 08xxxxxxxxxx" : "email@kamu.com"} />

          </div>
          <div>
            <label htmlFor="login-password" className="text-xs font-bold uppercase tracking-wider text-meow-gray">{"Password"}</label>
            <div className="relative">
              <input
                id="login-password" data-testid="login-password"
                type={showPwd ? "text" : "password"} required
                value={password} onChange={(e) => setPassword(e.target.value)}
                className="w-full mt-1 px-4 py-3 pr-12 rounded-2xl border-2 border-transparent bg-meow-bg focus:bg-white focus:border-meow-salmon outline-none transition"
                placeholder="••••••••" />

              <button type="button" aria-label={showPwd ? "Sembunyikan password" : "Tampilkan password"} onClick={() => setShowPwd(!showPwd)} className="absolute right-3 top-1/2 -translate-y-1/2 text-meow-gray" data-testid="toggle-pwd">
                {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <button type="submit" disabled={loading} className="w-full btn-primary disabled:opacity-60" data-testid="login-submit-btn">
            {loading ? "Sedang masuk..." : "Masuk"}
          </button>
          <Link to="/forgot-password" className="block text-right text-sm underline">Lupa Password?</Link>
        </form>

        <div className="my-6 flex items-center gap-2 text-xs text-meow-gray">
          <div className="h-px bg-meow-gray/30 flex-1" />
          <span>{"atau"}</span>
          <div className="h-px bg-meow-gray/30 flex-1" />
        </div>

        <GoogleAuthButton returnTo={returnTo} disabled={loading} />
        <FacebookAuthButton returnTo={returnTo} disabled={loading} />

        <p className="text-center text-sm text-meow-gray mt-6">{"Belum punya akun?"}
          {" "}
          <Link to={returnTo ? "/register?returnTo=" + encodeURIComponent(returnTo) : "/register"} className="text-meow-salmon font-bold" data-testid="register-link">{"Daftar di sini"}</Link>
        </p>
      </div>
    </div>);

};

export default LoginPage;
