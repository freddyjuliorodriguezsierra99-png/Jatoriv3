
import { GoogleGenAI, Modality, Type } from "@google/genai";

// Audio Decoding Utilities as per Gemini Guidelines for Raw PCM
function decode(base64: string) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

export interface WordMapping {
  original: string;
  translated: string;
}

export interface TranslationResponse {
  translatedText: string;
  detectedSourceLang: string;
  wordMap: WordMapping[];
}

export const translateText = async (text: string, from: string, to: string): Promise<TranslationResponse> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  
  const isAuto = from === 'auto';
  
  const response = await ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: isAuto 
      ? `Translate the following text to the language with code "${to}". 
         Detect the source language.
         Also, provide a detailed word-by-word mapping for EVERY important word in the text.
         Return the result in JSON format.
         
         Text to translate: ${text}`
      : `Translate the following text from "${from}" to "${to}". 
         Also, provide a detailed word-by-word mapping for EVERY important word in the text for a dictionary.
         Return the result in JSON format.
         
         Text to translate: ${text}`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          translatedText: { type: Type.STRING },
          detectedSourceLang: { type: Type.STRING },
          wordMap: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                original: { type: Type.STRING },
                translated: { type: Type.STRING },
              },
              required: ["original", "translated"],
            }
          }
        },
        required: ["translatedText", "detectedSourceLang", "wordMap"],
      }
    }
  });

  try {
    const result = JSON.parse(response.text || '{}');
    return {
      translatedText: result.translatedText || '',
      detectedSourceLang: result.detectedSourceLang || from,
      wordMap: result.wordMap || []
    };
  } catch (e) {
    console.error("Failed to parse translation response", e);
    return { 
      translatedText: response.text || '', 
      detectedSourceLang: from,
      wordMap: [] 
    };
  }
};

export const speakText = async (text: string, langCode: string) => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash-preview-tts",
    contents: [{ parts: [{ text: `Say clearly in ${langCode}: ${text}` }] }],
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: 'Kore' },
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) throw new Error("No audio data received");

  const outputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
  const audioBuffer = await decodeAudioData(
    decode(base64Audio),
    outputAudioContext,
    24000,
    1,
  );
  
  const source = outputAudioContext.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(outputAudioContext.destination);
  source.start();
};
