export function createLinks() {
    const id = crypto.randomUUID().replaceAll("-", "");
    const base = "https://vdo.ninja/?";
    return { publish: base + "push=" + id + "&screenshare", watch: base + "view=" + id };
}
