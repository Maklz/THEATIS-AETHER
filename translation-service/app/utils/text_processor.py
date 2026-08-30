import re
from typing import Tuple, Dict
from bs4 import BeautifulSoup

# List of terms that are forbidden to translate/alter
FORBIDDEN_TERMS = [
    "F-35", "HIMARS", "NASAMS", "Patriot", "Iron Dome", "Starlink", "Leopard 2",
    "Abrams", "T-90", "BTR", "BMP", "S-400", "MQ-9", "Bayraktar",
    "APT", "MITRE", "ATT&CK", "Telegram", "Discord", "GitHub", "RSS", "RSS Feed", "CVE", "IOC"
]

# Patterns for regex-based entities
PATTERNS = {
    "CVE": r"\bCVE-\d{4}-\d{4,8}\b",
    "MITRE": r"\bT\d{4}(?:\.\d{3})?\b",
    "SHA256": r"\b[a-fA-F0-9]{64}\b",
    "MD5": r"\b[a-fA-F0-9]{32}\b",
    "IPv4": r"\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b",
    "IPv6": r"\b(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}\b",
    "Email": r"\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b",
    "URL": r"\bhttps?://[^\s<>\"']+\b"
}

def clean_markup(text: str) -> str:
    """
    Cleans up HTML, JS, CSS, BBCode, Markdown and excessive whitespace
    """
    if not text:
        return ""
    
    # 1. Clean HTML/JS/CSS tags
    try:
        soup = BeautifulSoup(text, "html.parser")
        # Remove script and style elements
        for script in soup(["script", "style"]):
            script.decompose()
        text = soup.get_text()
    except Exception:
        # Fallback to simple regex strip for tags if BeautifulSoup fails
        text = re.sub(r"<[^>]+>", "", text)

    # 2. Clean BBCode
    text = re.sub(r"\[\/?[a-zA-Z]+[^\]]*\]", "", text)
    
    # 3. Clean some common markdown syntax (like links, bold, headers)
    text = re.sub(r"\[([^\]]+)\]\([^\)]+\)", r"\1", text) # Links [text](url) -> text
    text = re.sub(r"[*_`#\-\+=>\|]", " ", text) # Markdown characters

    # 4. Remove excessive whitespace, double line endings, tabulations
    text = re.sub(r"\r", "", text)
    text = re.sub(r"\t+", " ", text)
    text = re.sub(r" +", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text) # Reduce triple newlines to double

    return text.strip()

def mask_entities(text: str) -> Tuple[str, Dict[str, str]]:
    """
    Finds special entities and replaces them with temporary markers like __ENTITY_0__
    to prevent them from being translated.
    Returns: (masked_text, marker_to_original_mapping)
    """
    if not text:
        return "", {}

    entity_map = {}
    counter = 0

    # 1. Match specific forbidden words (case insensitive, but preserving exact text)
    for term in FORBIDDEN_TERMS:
        # Avoid matching as part of longer words
        pattern = rf"\b{re.escape(term)}\b"
        matches = re.findall(pattern, text, re.IGNORECASE)
        for match in set(matches):
            marker = f"__ENTITY_TERM_{counter}__"
            text = text.replace(match, marker)
            entity_map[marker] = match
            counter += 1

    # 2. Match complex patterns (URLs, IPs, Hashes, CVEs, MITRE ATT&CK)
    for key, pattern in PATTERNS.items():
        matches = re.findall(pattern, text, re.IGNORECASE)
        for match in set(matches):
            marker = f"__ENTITY_{key}_{counter}__"
            # Replace exactly (handle special cases with flags)
            text = text.replace(match, marker)
            entity_map[marker] = match
            counter += 1

    return text, entity_map

def unmask_entities(text: str, entity_map: Dict[str, str]) -> str:
    """
    Restores the masked entities with their original strings.
    """
    if not text or not entity_map:
        return text

    # Sort markers by length descending to prevent sub-string replacements
    for marker in sorted(entity_map.keys(), key=len, reverse=True):
        original = entity_map[marker]
        text = text.replace(marker, original)
        # Handle some model variations which add spaces like "__ENTITY_TERM_0__" -> "__ ENTITY_TERM_0__"
        spaced_marker = marker.replace("__", "__ ")
        text = text.replace(spaced_marker, original)
        spaced_marker_2 = marker.replace("__", " __ ")
        text = text.replace(spaced_marker_2, original)

    return text
