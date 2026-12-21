// Where files are kept (Stage 11).
//   CLOUDINARY_URL not set (my PC)  -> files stay in backend/storage on this computer
//   CLOUDINARY_URL set (online)     -> files go to Cloudinary, because Render's own disk
//                                      is wiped on every restart / redeploy
// Result videos are public links (a <video> tag can't send a login token; the name is random).
// Coach ID photos are PRIVATE ("authenticated"): only a signed link that expires opens them.
const fs = require("fs");
const path = require("path");
const config = require("../config");

const cloudinary = config.cloudinaryUrl ? require("cloudinary").v2 : null; // reads CLOUDINARY_URL itself
const PREFIX = "cloudinary/"; // stored names of cloud files start with this
const FOLDER = "talentlens";

const usingCloud = () => Boolean(cloudinary);

// A result video (annotated, with the skeleton). Returns the link the website plays.
async function saveResultVideo(localPath, fileName) {
  if (!cloudinary) return `/media/annotated/${fileName}`;
  const uploaded = await cloudinary.uploader.upload(localPath, {
    resource_type: "video",
    folder: `${FOLDER}/results`,
    public_id: path.parse(fileName).name,
    overwrite: true,
  });
  fs.rm(localPath, { force: true }, () => {}); // the cloud copy is the real one now
  return uploaded.secure_url;
}

// A coach's ID photo / PDF. Returns the name to save in the database.
async function saveCoachDocument(localPath, fileName) {
  if (!cloudinary) return fileName;
  const isPdf = path.extname(fileName).toLowerCase() === ".pdf";
  const uploaded = await cloudinary.uploader.upload(localPath, {
    resource_type: isPdf ? "raw" : "image",   // "raw" keeps PDFs exactly as sent
    type: "authenticated",                    // private: no public link
    folder: `${FOLDER}/coach-ids`,
  });
  fs.rm(localPath, { force: true }, () => {});
  return `${PREFIX}${uploaded.resource_type}/${uploaded.public_id}${isPdf ? "" : "." + uploaded.format}`;
}

function parseCloudName(stored) {
  const rest = stored.slice(PREFIX.length);
  const resourceType = rest.split("/")[0];
  const id = rest.slice(resourceType.length + 1);
  if (resourceType === "raw") return { resourceType, publicId: id, format: "" };
  const dot = id.lastIndexOf(".");
  return { resourceType, publicId: id.slice(0, dot), format: id.slice(dot + 1) };
}

// For the admin: where to open a coach's ID (a file path, or a private link valid for 1 hour).
function coachDocumentLink(stored) {
  if (!stored) return null;
  if (!stored.startsWith(PREFIX)) return path.join(config.coachIdsDir, stored);
  if (!cloudinary) return "(saved in Cloudinary - set CLOUDINARY_URL to open it)";
  const { resourceType, publicId, format } = parseCloudName(stored);
  return cloudinary.utils.private_download_url(publicId, format, {
    resource_type: resourceType,
    type: "authenticated",
    expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
  });
}

async function removeCoachDocument(stored) {
  if (!stored) return;
  if (!stored.startsWith(PREFIX)) {
    fs.rm(path.join(config.coachIdsDir, stored), { force: true }, () => {});
    return;
  }
  if (!cloudinary) return;
  const { resourceType, publicId } = parseCloudName(stored);
  await cloudinary.uploader
    .destroy(publicId, { resource_type: resourceType, type: "authenticated" })
    .catch(() => {}); // an old file we can't delete is not worth failing the request for
}

module.exports = { usingCloud, saveResultVideo, saveCoachDocument, coachDocumentLink, removeCoachDocument };
