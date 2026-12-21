if (Select-String -Path .env -Pattern '^GROQ_API_KEY=.+$' -Quiet) {
    Write-Host "Groq API key found in .env"
} else {
    Write-Host "Groq API key missing from .env"
}