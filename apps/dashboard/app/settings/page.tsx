"use client";

import { useState, useEffect } from "react";
import {
  Wrench,
  CheckCircle,
  AlertTriangle,
  Phone,
  Bot,
} from "lucide-react";
import { useBusiness } from "../../lib/businessContext";
import { updateBusiness, validateTwilio } from "../../lib/api";
import { useQueryClient } from "@tanstack/react-query";

export default function SettingsPage() {
  const qc = useQueryClient();
  const { business, businessId } = useBusiness();

  // Twilio state
  const [accountSid, setAccountSid] = useState("");
  const [authToken, setAuthToken] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [twilioLoading, setTwilioLoading] = useState(false);
  const [twilioMessage, setTwilioMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);

  // Agent state
  const [agentName, setAgentName] = useState("");
  const [agentVoice, setAgentVoice] = useState("");
  const [agentInstructions, setAgentInstructions] = useState("");
  const [agentLoading, setAgentLoading] = useState(false);
  const [agentMessage, setAgentMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);

  useEffect(() => {
    if (business) {
      setAccountSid(business.twilio_account_sid || "");
      setAuthToken(business.twilio_auth_token ? "••••••••••••••••" : "");
      setPhoneNumber(business.twilio_phone_number || "");
      setAgentName(business.agent_name || "Aria");
      setAgentVoice(business.agent_voice || "alloy");
      setAgentInstructions(business.agent_instructions || "");
    }
  }, [business]);

  async function handleSaveTwilio() {
    if (!businessId) return;
    setTwilioLoading(true);
    setTwilioMessage(null);
    try {
      let finalAuthToken = authToken;
      if (authToken === "••••••••••••••••" && business) {
        finalAuthToken = business.twilio_auth_token || "";
      }

      const res = await validateTwilio(businessId, accountSid, finalAuthToken, phoneNumber);
      if (res.valid) {
        await updateBusiness(businessId, {
          twilio_account_sid: accountSid,
          twilio_auth_token: finalAuthToken,
          twilio_phone_number: phoneNumber,
        });
        setTwilioMessage({ type: "success", text: "Twilio credentials validated and saved successfully." });
      } else {
        setTwilioMessage({ type: "error", text: "Invalid Twilio credentials or phone number." });
      }
    } catch (err: any) {
      setTwilioMessage({ type: "error", text: err.message || "Failed to save Twilio settings." });
    } finally {
      setTwilioLoading(false);
      setTimeout(() => setTwilioMessage(null), 5000);
    }
  }

  async function handleSaveAgent() {
    if (!businessId) return;
    setAgentLoading(true);
    setAgentMessage(null);
    try {
      await updateBusiness(businessId, {
        agent_name: agentName,
        agent_voice: agentVoice,
        agent_instructions: agentInstructions,
      });
      setAgentMessage({ type: "success", text: "Agent configuration saved successfully." });
    } catch (err: any) {
      setAgentMessage({ type: "error", text: err.message || "Failed to save agent settings." });
    } finally {
      setAgentLoading(false);
      setTimeout(() => setAgentMessage(null), 5000);
    }
  }

  return (
    <div className="space-y-6 animate-slide-up max-w-2xl">
      <div>
        <h1 className="text-xl font-bold text-text-primary">Settings</h1>
        <p className="text-sm text-text-muted mt-0.5">
          Manage your Twilio connection and Agent personality
        </p>
      </div>

      {/* ── Section 1: Twilio Config ── */}
      <section className="card space-y-5">
        <div className="flex items-center gap-2.5 border-b border-border pb-4">
          <Phone className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-semibold text-text-primary">Twilio Configuration</h2>
        </div>

        <div>
          <label className="label">Account SID</label>
          <input
            type="password"
            className="input font-mono"
            placeholder="AC..."
            value={accountSid}
            onChange={(e) => setAccountSid(e.target.value)}
          />
        </div>
        <div>
          <label className="label">Auth Token</label>
          <input
            type="password"
            className="input font-mono"
            value={authToken}
            onChange={(e) => setAuthToken(e.target.value)}
          />
        </div>
        <div>
          <label className="label">Twilio Phone Number</label>
          <input
            className="input font-mono"
            placeholder="+1234567890"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
          />
        </div>

        {twilioMessage && (
          <div className={`p-3 rounded-lg flex items-start gap-2 text-sm ${
            twilioMessage.type === 'success' ? 'bg-success/10 text-success border border-success/30' : 'bg-danger/10 text-danger border border-danger/30'
          }`}>
            {twilioMessage.type === 'success' ? <CheckCircle className="w-4 h-4 mt-0.5 flex-shrink-0" /> : <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />}
            {twilioMessage.text}
          </div>
        )}

        <button
          onClick={handleSaveTwilio}
          disabled={!accountSid || !authToken || !phoneNumber || twilioLoading}
          className="btn-primary w-full justify-center"
        >
          {twilioLoading ? "Saving & Validating..." : "Save Twilio Settings"}
        </button>
      </section>

      {/* ── Section 2: Agent Config ── */}
      <section className="card space-y-5">
        <div className="flex items-center gap-2.5 border-b border-border pb-4">
          <Bot className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-semibold text-text-primary">Agent Personality</h2>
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
          <label className="label">Custom Instructions</label>
          <textarea
            className="input h-32"
            placeholder="Additional instructions for your agent..."
            value={agentInstructions}
            onChange={(e) => setAgentInstructions(e.target.value)}
          />
        </div>

        {agentMessage && (
          <div className={`p-3 rounded-lg flex items-start gap-2 text-sm ${
            agentMessage.type === 'success' ? 'bg-success/10 text-success border border-success/30' : 'bg-danger/10 text-danger border border-danger/30'
          }`}>
            {agentMessage.type === 'success' ? <CheckCircle className="w-4 h-4 mt-0.5 flex-shrink-0" /> : <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />}
            {agentMessage.text}
          </div>
        )}

        <button
          onClick={handleSaveAgent}
          disabled={!agentName || agentLoading}
          className="btn-primary w-full justify-center"
        >
          {agentLoading ? "Saving..." : "Save Agent Settings"}
        </button>
      </section>
    </div>
  );
}
