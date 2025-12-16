import { GoogleGenAI } from "@google/genai";

// We use a singleton pattern for the AI client to ensure we use the selected key
let aiClient: GoogleGenAI | null = null;

const getAiClient = (): GoogleGenAI => {
  if (!aiClient) {
     // Fallback to env if available, though UI flow enforces manual selection for Veo
    aiClient = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });
  }
  return aiClient;
};

export const resetAiClient = () => {
  aiClient = null;
};

export const initializeAiClient = (apiKey: string) => {
  aiClient = new GoogleGenAI({ apiKey });
};

/**
 * Generates a 3D architectural flythrough video using Veo.
 * @param imageBase64 The 2D floorplan screenshot
 * @param prompt Text description of the scene
 */
export const generateFloorPlanVideo = async (imageBase64: string, promptInfo: string): Promise<string> => {
  const ai = getAiClient();
  
  // Clean base64 string
  const cleanBase64 = imageBase64.replace(/^data:image\/(png|jpeg|jpg);base64,/, '');

  const prompt = `Cinematic 3D architectural drone flythrough of a modern factory floor based on this layout. 
  The layout contains: ${promptInfo}. 
  Realistic lighting, 4k render, industrial style.`;

  try {
    let operation = await ai.models.generateVideos({
      model: 'veo-3.1-fast-generate-preview',
      prompt: prompt,
      image: {
        imageBytes: cleanBase64,
        mimeType: 'image/png',
      },
      config: {
        numberOfVideos: 1,
        resolution: '720p',
        aspectRatio: '9:16' // Mobile portrait video
      }
    });

    console.log("Video generation started...");

    // Poll for completion
    while (!operation.done) {
      await new Promise(resolve => setTimeout(resolve, 5000)); // Check every 5s
      console.log("Polling video status...");
      operation = await ai.operations.getVideosOperation({ operation: operation });
    }

    const videoUri = operation.response?.generatedVideos?.[0]?.video?.uri;
    
    if (!videoUri) {
      throw new Error("No video URI returned from Gemini.");
    }

    // We need to fetch the actual video blob because the URI requires the API key to access
    // and we don't want to expose the key in the DOM directly if possible, or just append it.
    // The instructions say: append API key when fetching.
    
    // However, to display it in a <video> tag, we need a blob URL or a signed URL.
    // Since we are client-side, we will fetch it with the key and create a blob URL.
    // Use process.env.API_KEY directly as per guidelines
    const response = await fetch(`${videoUri}&key=${process.env.API_KEY}`);
    
    if (!response.ok) {
        throw new Error(`Failed to fetch video bytes: ${response.statusText}`);
    }
    
    const blob = await response.blob();
    return URL.createObjectURL(blob);

  } catch (error: any) {
    console.error("Veo Generation Error:", error);
    // Handle the specific "Requested entity was not found" error for API key resets
    if (error.message?.includes("Requested entity was not found") || error.toString().includes("Requested entity was not found")) {
        throw new Error("API_KEY_INVALID");
    }
    throw error;
  }
};