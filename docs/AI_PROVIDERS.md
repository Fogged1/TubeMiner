# Bring your own provider keys

OpenRouter is the recommended unified starting point. Other optional providers are Google Gemini, ElevenLabs, OpenAI and Anthropic. Configure the corresponding environment variables in .env on local installations, or in the host's server secrets for cloud. Local setup can store keys in the local data directory with restrictive file permissions; environment-managed keys take priority. No secrets are returned to the browser. The local wizard sends the key transiently to the localhost backend.

Select provider and model per task in Studio Settings. Use the explicit Test connection action to verify credentials; some tests and all generation can incur usage charges. Model availability changes, and text/image/voice/video have different capabilities. Do not assume a listed model is available on your account.

Cloud deployment is one operator's keys per instance, not a public multi-tenant per-user key vault. Never share your deployment with untrusted users. Configure provider spend controls independently. If the optional Edge runner is enabled, also configure the same keys and approved IDs in the target project's Function Secrets.
