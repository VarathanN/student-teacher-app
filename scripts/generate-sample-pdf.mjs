import { mkdir, writeFile } from "node:fs/promises";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const pages = [
  ["Energy and Earth", "Energy moves through the Earth system in several forms. Sunlight is the main energy source for weather, oceans, and most life. Energy can be transferred or transformed, but it is not created from nothing."],
  ["Sunlight", "The Sun releases energy that travels through space as electromagnetic radiation. Some sunlight reaches Earth's surface. Clouds, ice, and bright surfaces reflect part of it back into space."],
  ["Waves and energy", "Electromagnetic waves carry energy without needing air or water to travel. Their wavelength and frequency describe the wave. Visible light is only a small part of the electromagnetic spectrum."],
  ["Heating the surface", "Land and water absorb sunlight and warm up. Dark surfaces often absorb more sunlight than bright surfaces. Different materials warm and cool at different rates."],
  ["Water changes state", "Water exists as a solid, liquid, and gas on Earth. Heating can change liquid water into water vapor. Cooling can change vapor into liquid droplets or ice crystals."],
  ["Evaporation", "Evaporation happens when liquid water gains enough energy to become water vapor. The process occurs at a liquid surface. Warm conditions and moving air can increase evaporation."],
  ["Condensation", "Water vapor cools as it rises through the atmosphere. When it cools enough, vapor condenses into tiny liquid droplets or ice crystals. These particles can gather to form clouds."],
  ["Precipitation", "Cloud droplets can collide and grow. When droplets or ice crystals become too heavy to remain suspended, they fall as precipitation. Rain, snow, sleet, and hail are forms of precipitation."],
  ["Collection and flow", "Precipitation can flow over land into streams and lakes, soak into soil, or return to the atmosphere. Gravity moves surface water downhill. The water cycle has no single starting point."],
  ["Photosynthesis overview", "Plants use photosynthesis to store light energy in chemical bonds. In this process, carbon dioxide and water are used to make sugars, and oxygen is released. Photosynthesis connects energy from sunlight to food webs."],
  ["Inside a chloroplast", "Most photosynthesis in a leaf takes place inside chloroplasts. Chlorophyll, a green pigment in chloroplast membranes, absorbs light energy. The chloroplast stroma is the fluid region where carbon fixation occurs."],
  ["Capturing light energy", "The light-dependent reactions occur in the thylakoid membranes of chloroplasts. Chlorophyll absorbs light and energizes electrons. Water molecules are split, oxygen is released, and energy carriers are formed."],
  ["Building sugar", "During the Calvin cycle, carbon dioxide is incorporated into organic molecules in the chloroplast stroma. The cycle uses energy carriers made by the light-dependent reactions. Its products can be used to build glucose and other carbohydrates."],
  ["Factors that affect photosynthesis", "The rate of photosynthesis can change with light intensity, carbon dioxide availability, and temperature. Very low light limits energy capture. Temperatures outside a plant's useful range can slow the chemical reactions."],
  ["Energy in food webs", "Sugars made during photosynthesis store chemical energy. Plants use some sugar for growth and cellular respiration. Animals obtain this stored energy by eating plants or by eating other animals."],
  ["Ecosystems and matter", "Energy flows through an ecosystem while matter is recycled. Photosynthesis removes carbon dioxide from the surrounding environment, and cellular respiration returns carbon dioxide. Producers form the base of many food webs."],
];

const pdf = await PDFDocument.create();
const font = await pdf.embedFont(StandardFonts.Helvetica);
const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

for (let index = 0; index < pages.length; index += 1) {
  const [title, body] = pages[index];
  const page = pdf.addPage([612, 792]);
  page.drawText(`Page ${index + 1}`, { x: 54, y: 738, size: 10, font, color: rgb(0.35, 0.4, 0.48) });
  page.drawText(title, { x: 54, y: 700, size: 22, font: bold, color: rgb(0.12, 0.21, 0.36) });

  const words = body.split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length > 78) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  lines.forEach((text, lineIndex) => {
    page.drawText(text, { x: 54, y: 650 - lineIndex * 20, size: 12, font });
  });
}

await mkdir("examples", { recursive: true });
await writeFile("examples/sample-science-textbook.pdf", await pdf.save());
console.log("Created examples/sample-science-textbook.pdf (16 pages).");
