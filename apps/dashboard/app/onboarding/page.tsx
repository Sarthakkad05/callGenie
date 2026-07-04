"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { useBusiness } from "../../lib/businessContext";
import {
  updateBusiness,
  validateTwilio,
  reseedForBusiness,
} from "../../lib/api";
import {
  CheckCircle,
  AlertTriangle,
  Upload,
  RefreshCw,
  FileText,
  X,
  Store,
  Phone,
  Bot,
  Database,
} from "lucide-react";

export default function OnboardingPage() {
  const router = useRouter();
  const { businessId, business } = useBusiness();
  const initialStep = business?.onboarding_step || 1;

  const [step, setStep] = useState(initialStep);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1
  const [name, setName] = useState("");
  const [type, setType] = useState("");

  // Step 2
  const [accountSid, setAccountSid] = useState("");
  const [authToken, setAuthToken] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [twilioValid, setTwilioValid] = useState(false);

  // Step 3
  const [agentName, setAgentName] = useState("Aria");
  const [agentVoice, setAgentVoice] = useState("alloy");
  const [agentInstructions, setAgentInstructions] = useState("");

  // Step 4
  const [files, setFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleNextStep(data: any, isFinal = false) {
    if (!businessId) return;
    setLoading(true);
    setError(null);
    try {
      const nextStep = isFinal ? step : step + 1;
      await updateBusiness(businessId, {
        ...data,
        onboarding_step: nextStep,
        onboarding_complete: isFinal,
      });

      if (isFinal) {
        router.push("/");
      } else {
        setStep(nextStep);
      }
    } catch (err: any) {
      setError(err.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  async function handleValidateTwilio() {
    if (!businessId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await validateTwilio(businessId, accountSid, authToken, phoneNumber);
      if (res.valid) {
        setTwilioValid(true);
      } else {
        setError("Invalid Twilio credentials or phone number.");
      }
    } catch (err: any) {
      setError(err.message || "Failed to validate Twilio.");
    } finally {
      setLoading(false);
    }
  }

  async function handleUploadAndFinish() {
    if (!businessId) return;
    setLoading(true);
    setError(null);
    try {
      if (files.length > 0) {
        await reseedForBusiness(businessId, files);
      }
      await handleNextStep({}, true);
    } catch (err: any) {
      setError(err.message || "Failed to upload knowledge base.");
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-background flex flex-col items-center py-16 px-4">
      <div className="w-full max-w-2xl">
        <h1 className="text-3xl font-bold text-text-primary mb-2 text-center">
          Welcome to CallGenie
        </h1>
        <p className="text-text-secondary text-center mb-8">
          Let's set up your AI voice agent in 4 simple steps.
        </p>

        {/* Stepper */}
        <div className="flex items-center justify-between mb-8 relative">
          <div className="absolute left-0 top-1/2 -translate-y-1/2 w-full h-0.5 bg-border -z-10" />
          {[
            { id: 1, icon: Store, label: "Business" },
            { id: 2, icon: Phone, label: "Phone" },
            { id: 3, icon: Bot, label: "Agent" },
            { id: 4, icon: Database, label: "Knowledge" },
          ].map((s) => (
            <div key={s.id} className="flex flex-col items-center gap-2 bg-background px-2">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center border-2 transition-colors ${
                  step > s.id
                    ? "bg-primary border-primary text-white"
                    : step === s.id
                    ? "bg-surface border-primary text-primary"
                    : "bg-surface border-border text-text-muted"
                }`}
              >
                <s.icon className="w-4 h-4" />
              </div>
              <span className={`text-xs font-medium ${step >= s.id ? "text-text-primary" : "text-text-muted"}`}>
                {s.label}
              </span>
            </div>
          ))}
        </div>

        <div className="card p-8 bg-surface shadow-xl">
          {error && (
            <div className="mb-6 p-3 bg-danger/10 border border-danger/30 rounded-lg flex items-start gap-2 text-sm text-danger">
              <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4 animate-slide-up">
              <div>
                <h2 className="text-xl font-bold mb-1">Business Details</h2>
                <p className="text-sm text-text-muted mb-4">What's the name of your business?</p>
              </div>
              <div>
                <label className="label">Business Name</label>
                <input
                  className="input"
                  placeholder="e.g. Aria Wellness Clinic"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div>
                <label className="label">Business Type</label>
                <input
                  className="input"
                  placeholder="e.g. Healthcare, Salon, Consulting"
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                />
              </div>
              <button
                disabled={!name || loading}
                onClick={() => handleNextStep({ name, type })}
                className="btn-primary w-full justify-center mt-6"
              >
                {loading ? "Saving..." : "Next Step"}
              </button>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4 animate-slide-up">
              <div>
                <h2 className="text-xl font-bold mb-1">Connect Twilio</h2>
                <p className="text-sm text-text-muted mb-4">Your agent needs a phone number to receive calls.</p>
              </div>
              <div>
                <label className="label">Account SID</label>
                <input
                  type="password"
                  className="input font-mono"
                  placeholder="AC..."
                  value={accountSid}
                  onChange={(e) => {
                    setAccountSid(e.target.value);
                    setTwilioValid(false);
                  }}
                />
              </div>
              <div>
                <label className="label">Auth Token</label>
                <input
                  type="password"
                  className="input font-mono"
                  value={authToken}
                  onChange={(e) => {
                    setAuthToken(e.target.value);
                    setTwilioValid(false);
                  }}
                />
              </div>
              <div>
                <label className="label">Twilio Phone Number</label>
                <input
                  className="input font-mono"
                  placeholder="+1234567890"
                  value={phoneNumber}
                  onChange={(e) => {
                    setPhoneNumber(e.target.value);
                    setTwilioValid(false);
                  }}
                />
              </div>
              
              {!twilioValid ? (
                <button
                  disabled={!accountSid || !authToken || !phoneNumber || loading}
                  onClick={handleValidateTwilio}
                  className="btn-secondary w-full justify-center mt-4"
                >
                  {loading ? "Validating..." : "Validate Credentials"}
                </button>
              ) : (
                <div className="p-3 bg-success/10 border border-success/30 rounded-lg flex items-center gap-2 text-sm text-success mt-4">
                  <CheckCircle className="w-4 h-4" />
                  Twilio credentials validated!
                </div>
              )}

              <button
                disabled={!twilioValid || loading}
                onClick={() => handleNextStep({
                  twilio_account_sid: accountSid,
                  twilio_auth_token: authToken,
                  twilio_phone_number: phoneNumber,
                })}
                className="btn-primary w-full justify-center mt-4"
              >
                {loading ? "Saving..." : "Next Step"}
              </button>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4 animate-slide-up">
              <div>
                <h2 className="text-xl font-bold mb-1">Agent Personality</h2>
                <p className="text-sm text-text-muted mb-4">How should your agent sound and behave?</p>
              </div>
              <div>
                <label className="label">Agent Name</label>
                <input
                  className="input"
                  value={agentName}
                  onChange={(e) => setAgentName(e.target.value)}
                />
              </div>
              <div>
                <label className="label">Agent Voice</label>
                <select
                  className="input"
                  value={agentVoice}
                  onChange={(e) => setAgentVoice(e.target.value)}
                >
                  <option value="alloy">Alloy (Neutral)</option>
                  <option value="echo">Echo (Male)</option>
                  <option value="fable">Fable (British Male)</option>
                  <option value="onyx">Onyx (Deep Male)</option>
                  <option value="nova">Nova (Female)</option>
                  <option value="shimmer">Shimmer (Clear Female)</option>
                </select>
              </div>
              <div>
                <label className="label">Custom Instructions (Optional)</label>
                <textarea
                  className="input h-32"
                  placeholder="Additional instructions for your agent..."
                  value={agentInstructions}
                  onChange={(e) => setAgentInstructions(e.target.value)}
                />
              </div>
              <button
                disabled={!agentName || loading}
                onClick={() => handleNextStep({
                  agent_name: agentName,
                  agent_voice: agentVoice,
                  agent_instructions: agentInstructions,
                })}
                className="btn-primary w-full justify-center mt-6"
              >
                {loading ? "Saving..." : "Next Step"}
              </button>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4 animate-slide-up">
              <div>
                <h2 className="text-xl font-bold mb-1">Knowledge Base</h2>
                <p className="text-sm text-text-muted mb-4">Upload documents for your agent to learn from.</p>
              </div>
              
              <div
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const valid = Array.from(e.dataTransfer.files).filter((f) => 
                    [".md", ".txt", ".pdf"].some(ext => f.name.toLowerCase().endsWith(ext))
                  );
                  setFiles(prev => [...prev, ...valid].slice(0, 5));
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`relative border-2 border-dashed rounded-xl p-8 flex flex-col items-center gap-3 cursor-pointer transition-all duration-200 ${
                  isDragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-surface-2"
                }`}
              >
                <Upload className={`w-8 h-8 transition-colors ${isDragging ? "text-primary" : "text-text-muted"}`} />
                <div className="text-center">
                  <p className="text-sm font-medium text-text-secondary">Drop files here or click to upload</p>
                  <p className="text-xs text-text-muted mt-1">.md, .txt, .pdf (max 5 files)</p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  multiple
                  accept=".md,.txt,.pdf"
                  onChange={(e) => {
                    if (e.target.files) {
                      const valid = Array.from(e.target.files).filter((f) => 
                        [".md", ".txt", ".pdf"].some(ext => f.name.toLowerCase().endsWith(ext))
                      );
                      setFiles(prev => [...prev, ...valid].slice(0, 5));
                    }
                  }}
                />
              </div>

              {files.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-4">
                  {files.map((f, i) => (
                    <div key={i} className="flex items-center gap-2 px-3 py-1.5 bg-surface-2 border border-border rounded-lg text-xs">
                      <FileText className="w-3.5 h-3.5 text-primary" />
                      <span className="truncate max-w-[150px]">{f.name}</span>
                      <button onClick={() => setFiles(prev => prev.filter((_, j) => j !== i))} className="text-text-muted hover:text-danger">
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex gap-3 mt-6">
                <button
                  disabled={loading}
                  onClick={() => handleNextStep({}, true)}
                  className="btn-secondary flex-1 justify-center"
                >
                  Skip for now
                </button>
                <button
                  disabled={loading || files.length === 0}
                  onClick={handleUploadAndFinish}
                  className="btn-primary flex-1 justify-center"
                >
                  {loading ? <><RefreshCw className="w-4 h-4 animate-spin mr-2"/> Uploading...</> : "Upload & Finish"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
