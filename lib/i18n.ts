export type Locale = "en" | "es" | "pt";

const KEY = "ground.locale";
let current: Locale = "en";
let loaded = false;
const listeners = new Set<() => void>();

function initialLocale(): Locale {
  if (typeof window === "undefined") return "en";
  try {
    const saved = window.localStorage.getItem(KEY);
    if (saved === "en" || saved === "es" || saved === "pt") return saved;
  } catch {
    // Ignore storage errors.
  }
  const nav = (window.navigator.language || "").toLowerCase();
  if (nav.startsWith("es")) return "es";
  if (nav.startsWith("pt")) return "pt";
  return "en";
}

export function getLocale(): Locale {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    current = initialLocale();
  }
  return current;
}

export function setLocale(next: Locale) {
  current = next;
  loaded = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // Ignore storage errors.
    }
  }
  for (const listener of listeners) listener();
}

export function subscribeLocale(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const ES: Record<string, string> = {
  "Large files? Run locally": "¿Archivos grandes? Ejecuta la aplicación localmente",
  "Your browser uses this computer’s memory and processor. For large fields, use a desktop and close unused tabs.": "El navegador usa la memoria y el procesador de este equipo. Para campos grandes, usa una computadora de escritorio y cierra las pestañas que no necesites.",
  "Download ZIP": "Descargar ZIP",
  "Extract the ZIP. On macOS, open Terminal in the extracted folder and run bash start.sh. On Windows, double-click Start.cmd. Keep the terminal open and use the address it shows.": "Descomprime el ZIP. En macOS, abre Terminal en la carpeta extraída y ejecuta bash start.sh. En Windows, haz doble clic en Start.cmd. Mantén la terminal abierta y usa la dirección que muestra.",
  "Language": "Idioma",
  "Zoom in": "Acercar",
  "Zoom out": "Alejar",
  "Files stay in this browser.": "Los archivos permanecen en este navegador.",
  "Choose": "Elegir",
  "Replace": "Cambiar",
  "Remove": "Quitar",
  "Stop": "Detener",
  "Running locally": "Ejecutando en local",
  "Stopped": "Detenido",
  "Reload page": "Recargar página",
  "{app} stopped running": "{app} dejó de ejecutarse",
  "The terminal window that runs {app} was closed, so this page can no longer process files. Open the {app} folder and run `bash start.sh` (macOS) or `Start.cmd` (Windows), then reload this page.": "Se cerró la ventana de terminal que ejecuta {app}, así que esta página ya no puede procesar archivos. Abre la carpeta de {app} y ejecuta `bash start.sh` (macOS) o `Start.cmd` (Windows), luego recarga esta página.",
  "Choose a TIFF or BigTIFF file.": "Elige un archivo TIFF o BigTIFF.",
  "Use a north-up UTM GeoTIFF in metres.": "Usa un GeoTIFF UTM en metros con el norte hacia arriba.",
  "Choose a single-band DSM with elevations in metres.": "Elige un DSM de una banda con elevaciones en metros.",
  "Choose an 8-bit RGB GeoTIFF.": "Elige un GeoTIFF RGB de 8 bits.",
  "Check that both files overlap and share a UTM zone and datum.": "Comprueba la superposición, zona UTM y datum de ambos archivos.",
  "Choose a valid DSM pixel.": "Elige un píxel válido del DSM.",
  "No usable elevations found.": "No hay elevaciones válidas.",
  "Add points around the field and in large gaps.": "Agrega puntos en los bordes y en los huecos grandes.",
  "Could not read or process this raster. Check the files and try again.": "No se pudo procesar el ráster. Revisa los archivos e inténtalo de nuevo.",
  "RGB orthomosaic (optional)": "Ortomosaico RGB (opcional)",
  "Use aligned imagery to exclude green vegetation.": "Usa imágenes alineadas para excluir la vegetación verde.",
  "Use a UTM DSM in metres. RGB helps find and review bare soil. All elevations come from the DSM.": "Usa un DSM en UTM y en metros. La imagen RGB ayuda a identificar y revisar el suelo desnudo. Todas las elevaciones provienen del DSM.",
  "ground points": "puntos de suelo",
  "Raised beds": "Caballones",
  "m apart": "m de separación",
  "cm high (estimated)": "cm de altura estimada",
  "Rows detected. Bed height unclear. Using point interpolation only. Check a bare-soil flight.": "Se detectaron hileras. La altura de los caballones es incierta. Solo se interpolan los puntos. Revisa un vuelo con suelo desnudo.",
  "Undo": "Deshacer",
  "Hide points": "Ocultar puntos",
  "Show points": "Mostrar puntos",
  "Check for bare soil throughout the field and along its edges. Click a point to remove it or click the map to add one.": "Busca suelo desnudo dentro del campo y en los bordes. Haz clic en un punto para quitarlo o en el mapa para agregarlo.",
  "Aim for at least 30 well-distributed points.": "Procura tener al menos 30 puntos bien distribuidos.",
  "Review the suggested points before interpolating.": "Revisa los puntos sugeridos antes de interpolar.",
  "Water or closed canopy can hide the ground. Use a bare-soil flight if needed.": "El agua o la vegetación densa pueden ocultar el suelo. Si es necesario, usa un vuelo con suelo desnudo.",
  "of valid DSM pixels covered": "de píxeles válidos del DSM cubiertos",
  "negative heights": "alturas negativas",
  "Check wide spans between points. Areas outside the mesh stay NoData. CHM keeps negative values.": "Revisa las zonas con puntos muy separados. Fuera de la malla no hay datos. El CHM conserva los valores negativos.",
  "Save points": "Guardar puntos",
  "Review points": "Revisar puntos",
  "Interpolate DTM": "Interpolar DTM",
  "Find ground points": "Detectar puntos de suelo",
  "Developed by": "Desarrollado por",
  "Ground is a personal project and is not affiliated with or endorsed by Texas A&M AgriLife Research.": "Ground es un proyecto personal sin afiliación ni respaldo de Texas A&M AgriLife Research.",
  "Fit field": "Centrar campo",
  "Satellite basemap": "Mapa satelital",
  "Turn off the satellite basemap with the layers button before opening a file.": "Desactiva el mapa satelital con el botón de capas antes de abrir un archivo.",
  "Review ground points and interpolate a digital terrain model from a drone surface model. Files stay in this browser.": "Revisa puntos de suelo e interpola un modelo digital del terreno. Los archivos quedan en el navegador."
};
const PT: Record<string, string> = {
  "Large files? Run locally": "Arquivos grandes? Execute localmente",
  "Your browser uses this computer’s memory and processor. For large fields, use a desktop and close unused tabs.": "O navegador usa a memória e o processador deste computador. Para campos grandes, use um computador de mesa e feche as abas que não estiver usando.",
  "Download ZIP": "Baixar ZIP",
  "Extract the ZIP. On macOS, open Terminal in the extracted folder and run bash start.sh. On Windows, double-click Start.cmd. Keep the terminal open and use the address it shows.": "Extraia o ZIP. No macOS, abra o Terminal na pasta extraída e execute bash start.sh. No Windows, clique duas vezes em Start.cmd. Mantenha o terminal aberto e use o endereço indicado.",
  "Language": "Idioma",
  "Zoom in": "Aproximar",
  "Zoom out": "Afastar",
  "Files stay in this browser.": "Os arquivos permanecem neste navegador.",
  "Choose": "Escolher",
  "Replace": "Trocar",
  "Remove": "Remover",
  "Stop": "Parar",
  "Running locally": "Executando localmente",
  "Stopped": "Parado",
  "Reload page": "Recarregar página",
  "{app} stopped running": "{app} parou de executar",
  "The terminal window that runs {app} was closed, so this page can no longer process files. Open the {app} folder and run `bash start.sh` (macOS) or `Start.cmd` (Windows), then reload this page.": "A janela do terminal que executa {app} foi fechada, então esta página não pode mais processar arquivos. Abra a pasta do {app} e execute `bash start.sh` (macOS) ou `Start.cmd` (Windows), depois recarregue esta página.",
  "Choose a TIFF or BigTIFF file.": "Escolha um arquivo TIFF ou BigTIFF.",
  "Use a north-up UTM GeoTIFF in metres.": "Use um GeoTIFF UTM em metros com o norte para cima.",
  "Choose a single-band DSM with elevations in metres.": "Escolha um DSM de uma banda com elevações em metros.",
  "Choose an 8-bit RGB GeoTIFF.": "Escolha um GeoTIFF RGB de 8 bits.",
  "Check that both files overlap and share a UTM zone and datum.": "Verifique a sobreposição, zona UTM e datum dos dois arquivos.",
  "Choose a valid DSM pixel.": "Escolha um pixel válido do DSM.",
  "No usable elevations found.": "Nenhuma elevação válida.",
  "Add points around the field and in large gaps.": "Adicione pontos nas bordas e nas grandes lacunas.",
  "Could not read or process this raster. Check the files and try again.": "Erro ao processar o raster. Verifique os arquivos e tente de novo.",
  "RGB orthomosaic (optional)": "Ortomosaico RGB (opcional)",
  "Use aligned imagery to exclude green vegetation.": "Use imagens alinhadas para excluir vegetação verde.",
  "Use a UTM DSM in metres. RGB helps find and review bare soil. All elevations come from the DSM.": "Use um DSM em UTM e em metros. A imagem RGB ajuda a identificar e revisar o solo exposto. Todas as elevações vêm do DSM.",
  "ground points": "pontos de solo",
  "Raised beds": "Canteiros elevados",
  "m apart": "m de espaçamento",
  "cm high (estimated)": "cm de altura estimada",
  "Rows detected. Bed height unclear. Using point interpolation only. Check a bare-soil flight.": "Fileiras detectadas. Altura dos canteiros incerta. Apenas os pontos serão interpolados. Confira um voo com solo exposto.",
  "Undo": "Desfazer",
  "Hide points": "Ocultar pontos",
  "Show points": "Mostrar pontos",
  "Check for bare soil throughout the field and along its edges. Click a point to remove it or click the map to add one.": "Procure solo exposto no campo e nas bordas. Clique em um ponto para removê-lo ou no mapa para adicionar um.",
  "Aim for at least 30 well-distributed points.": "Procure ter pelo menos 30 pontos bem distribuídos.",
  "Review the suggested points before interpolating.": "Revise os pontos sugeridos antes de interpolar.",
  "Water or closed canopy can hide the ground. Use a bare-soil flight if needed.": "A água ou o dossel fechado podem ocultar o solo. Se necessário, use um voo com solo exposto.",
  "of valid DSM pixels covered": "dos pixels válidos do DSM cobertos",
  "negative heights": "alturas negativas",
  "Check wide spans between points. Areas outside the mesh stay NoData. CHM keeps negative values.": "Confira as áreas com pontos distantes entre si. Fora da malha não há dados. O CHM mantém valores negativos.",
  "Save points": "Salvar pontos",
  "Review points": "Revisar pontos",
  "Interpolate DTM": "Interpolar DTM",
  "Find ground points": "Detectar pontos de solo",
  "Developed by": "Desenvolvido por",
  "Ground is a personal project and is not affiliated with or endorsed by Texas A&M AgriLife Research.": "Ground é um projeto pessoal sem vínculo ou endosso da Texas A&M AgriLife Research.",
  "Fit field": "Centralizar campo",
  "Satellite basemap": "Mapa de satélite",
  "Turn off the satellite basemap with the layers button before opening a file.": "Desative o mapa de satélite no botão de camadas antes de abrir um arquivo.",
  "Review ground points and interpolate a digital terrain model from a drone surface model. Files stay in this browser.": "Revise pontos de solo e interpole um modelo digital de terreno. Os arquivos ficam no navegador."
};

export function translate(locale: Locale, text: string): string {
  if (locale === "es") return ES[text] ?? text;
  if (locale === "pt") return PT[text] ?? text;
  return text;
}

export function fill(locale: Locale, template: string, values: Record<string, string | number>): string {
  let out = translate(locale, template);
  for (const [k, v] of Object.entries(values)) {
    out = out.replaceAll(`{${k}}`, String(v));
  }
  return out;
}
