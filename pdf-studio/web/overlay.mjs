export function normalizedPoint(x,y,media,rotation){const u=(x-media[0])/(media[2]-media[0]),v=(y-media[1])/(media[3]-media[1]);switch(rotation){case 90:return [v,u];case 180:return [1-u,v];case 270:return [1-v,1-u];default:return [u,1-v];}}

