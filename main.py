import os
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from typing import List
from dotenv import load_dotenv

# Load env variables from .env
load_dotenv()

# Verify API key is present
api_key = os.getenv("GEMINI_API_KEY")
if not api_key:
    print("WARNING: GEMINI_API_KEY environment variable not set. Please set it in .env file.")

from google import genai

app = FastAPI(title="Recipe AI Generator")

class RecipeRequest(BaseModel):
    ingredients: List[str]
    cuisine: str
    diet: str

@app.post("/api/generate")
async def generate_recipe_endpoint(request: RecipeRequest):
    ingredients_str = ",".join(request.ingredients)
    prompt = f"""
  Generate upto 5 food recipes using these ingredients: {ingredients_str}.
  For each recipe, present the recipe name, and lay out the cooking/preparation process in clear, step-by-step numbered points from the very starting prep to the well-made recipe.
  Each recipe must be detailed and clear, but MUST NOT exceed 200 words in total.
  Cuisine: {request.cuisine}
  Diet: {request.diet}
  """
    
    try:
        # User's exact client and API call structure
        client = genai.Client()
        try:
            # First attempt: Using client.interactions.create (user's exact code)
            interaction = client.interactions.create(
                model="gemini-3.5-flash",
                input=prompt
            )
            output_text = interaction.output_text
        except (AttributeError, Exception) as e:
            print(f"Primary method failed ({type(e).__name__}: {e}). Trying fallback method client.models.generate_content...")
            # Fallback method using standard google-genai API (e.g. if interactions is not in the SDK version)
            # Try gemini-2.5-flash first (standard latest model), then gemini-1.5-flash
            try:
                response = client.models.generate_content(
                    model="gemini-2.5-flash",
                    contents=prompt
                )
                output_text = response.text
            except Exception as e2:
                print(f"Fallback 1 failed ({e2}). Trying gemini-2.5-flash-lite...")
                response = client.models.generate_content(
                    model="gemini-2.5-flash-lite",
                    contents=prompt
                )
                output_text = response.text

        return {"recipe": output_text}
    except Exception as e:
        print(f"Error calling Gemini API: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to generate recipes: {str(e)}")

# Serve index.html at root
@app.get("/")
async def read_index():
    return FileResponse("index.html")

# Serve static files from root
@app.get("/style.css")
async def read_style():
    return FileResponse("style.css")

@app.get("/app.js")
async def read_js():
    return FileResponse("app.js")

@app.get("/hero.png")
async def read_hero():
    return FileResponse("hero.png")

if __name__ == "__main__":
    import uvicorn
    # Run the server
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
