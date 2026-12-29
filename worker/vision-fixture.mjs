// Fixed synthetic two-color PNG; never uses user files.
export const imageFixture=Object.freeze({image:true,mimeType:"image/png",data:"iVBORw0KGgoAAAANSUhEUgAAAIAAAABACAIAAABdtOgoAAAAd0lEQVR42u3RAQkAMAwEse+UTN1018mqo5BTcJDq7O6+v/r/RAAACAAAAQAgAAAEAIAAABAAAAIAQAAACAAAAQAgAAAEAIAAABAAAAIAQAAACAAAAQAgAAAEAIAAABAAAAIAQAAACAAAAQAgAAAEAIAAABAAAMoAz8oC5YU0AmcAAAAASUVORK5CYII="});
export const visionQuestion="Identify the dominant color of the LEFT half and then the RIGHT half of this image. Reply with exactly two English color names, in order, separated by a space.";
export const matchesVisionAnswer=value=>typeof value==="string"&&/^RED[ ,]+BLUE[.]?$/i.test(value.trim());
